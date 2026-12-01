import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import * as OTPAuth from "otpauth";
import { POST as enrollPost } from "@/app/api/auth/mfa/enroll/route";
import { POST as verifyPost } from "@/app/api/auth/mfa/verify/route";
import { POST as challengePost } from "@/app/api/auth/mfa/challenge/route";
import { POST as stepUpPost } from "@/app/api/auth/step-up/route";
import { GET as meGet } from "@/app/api/me/route";
import { decrypt } from "@/server/crypto";
import { json } from "@/server/http/json";
import { resetRateLimits } from "@/server/http/rate-limit";
import { withApi } from "@/server/http/with-api";
import { callRoute } from "../helpers/call-route";
import { applyTestEnv } from "../helpers/test-env";
import { ORIGIN, ensureUser, loginAs } from "../helpers/auth";

applyTestEnv();

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL ?? process.env.DATABASE_URL } },
});

function totpNow(secretBase32: string): string {
  return new OTPAuth.TOTP({
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  }).generate();
}

async function enrollAndEnable(cookie: string, userId: string): Promise<{ secret: string; recoveryCodes: string[] }> {
  const enroll = await callRoute(enrollPost, {
    method: "POST",
    headers: { cookie, origin: ORIGIN },
  });
  expect(enroll.status).toBe(200);
  const body = (await enroll.json()) as { otpauthUri: string; recoveryCodes: string[] };
  const row = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const secret = decrypt(row.mfaSecretEnc!, userId);
  const verify = await callRoute(verifyPost, {
    method: "POST",
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ code: totpNow(secret) }),
  });
  expect(verify.status).toBe(200);
  return { secret, recoveryCodes: body.recoveryCodes };
}

/** Probe: an ADMIN, step-up-protected handler (the real admin routes arrive in later phases). */
const stepUpProbe = withApi(
  { auth: ["ADMIN"], stepUp: true, route: "/api/test/step-up-probe" },
  async () => json(200, { ok: true }),
);

describe("J18 MFA, step-up & session timeouts", () => {
  let support: { id: string; email: string; password: string };
  let customer: { id: string; email: string; password: string };
  let admin: { id: string; email: string; password: string };
  let other: { id: string; email: string };

  beforeAll(async () => {
    await prisma.$connect();
    support = {
      ...(await ensureUser(prisma, { email: "sup-j18@example.test", role: "SUPPORT" })).user,
      password: "CorrectHorseBattery!",
    };
    customer = {
      ...(await ensureUser(prisma, { email: "cu-j18@example.test", role: "CUSTOMER" })).user,
      password: "CorrectHorseBattery!",
    };
    admin = {
      ...(await ensureUser(prisma, { email: "ad-j18@example.test", role: "ADMIN" })).user,
      password: "CorrectHorseBattery!",
    };
    other = (await ensureUser(prisma, { email: "ad2-j18@example.test", role: "ADMIN" })).user;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    resetRateLimits();
    await prisma.session.deleteMany({
      where: { userId: { in: [support.id, customer.id, admin.id, other.id] } },
    });
    await prisma.user.updateMany({
      where: { id: { in: [support.id, customer.id, admin.id, other.id] } },
      data: { mfaSecretEnc: null, mfaEnabledAt: null, recoveryCodeHashes: [] },
    });
    // Audit rows are append-only (FT-25): never deleted here.
  });

  it("J18-T1 (FT-21) SUPPORT logs in, skips MFA, calls a staff endpoint → 403 MFA_REQUIRED", async () => {
    const { cookie } = await loginAs(support.email, "CorrectHorseBattery!", {
      completeMfa: false,
    });
    const res = await callRoute(meGet, { headers: { cookie } });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("MFA_REQUIRED");
  });

  it("J18-T2 valid TOTP completes login; invalid → 401 + mfa_challenge_failed; 6th failure → 429", async () => {
    const { cookie } = await loginAs(support.email, "CorrectHorseBattery!", {
      completeMfa: false,
    });
    const { secret } = await enrollAndEnable(cookie, support.id);

    const bad = await callRoute(challengePost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ code: "000000" }),
    });
    expect(bad.status).toBe(401);
    expect(
      await prisma.auditEvent.count({
        where: { action: "mfa_challenge_failed", actorId: support.id },
      }),
    ).toBeGreaterThanOrEqual(1);

    const ok = await callRoute(challengePost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ code: totpNow(secret) }),
    });
    expect(ok.status).toBe(200);

    // Fresh session for failure storm
    const again = await loginAs(support.email, undefined, { completeMfa: false });
    await enrollAndEnable(again.cookie, support.id);
    resetRateLimits();
    for (let i = 0; i < 5; i++) {
      const res = await callRoute(challengePost, {
        method: "POST",
        headers: { cookie: again.cookie, origin: ORIGIN, "content-type": "application/json" },
        body: JSON.stringify({ code: "111111" }),
      });
      expect(res.status).toBe(401);
    }
    const limited = await callRoute(challengePost, {
      method: "POST",
      headers: { cookie: again.cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ code: "111111" }),
    });
    expect(limited.status).toBe(429);
  }, 30_000); // ~9 Argon2 verifications + two enrolments

  it("J18-T3 recovery code works once, second use fails", async () => {
    const { cookie } = await loginAs(support.email, "CorrectHorseBattery!", {
      completeMfa: false,
    });
    const { recoveryCodes } = await enrollAndEnable(cookie, support.id);
    const code = recoveryCodes[0]!;
    expect(
      (
        await callRoute(challengePost, {
          method: "POST",
          headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({ code }),
        })
      ).status,
    ).toBe(200);

    await prisma.session.updateMany({
      where: { userId: support.id },
      data: { mfaCompletedAt: null },
    });
    expect(
      (
        await callRoute(challengePost, {
          method: "POST",
          headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
          body: JSON.stringify({ code }),
        })
      ).status,
    ).toBe(401);
  });

  it("J18-T4 step-up-protected route without/expired/fresh step-up", async () => {
    const { cookie } = await loginAs(admin.email, undefined, { completeMfa: false });
    const { secret } = await enrollAndEnable(cookie, admin.id);
    await callRoute(challengePost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ code: totpNow(secret) }),
    });

    const noStep = await callRoute(stepUpProbe, {
      method: "POST",
      url: "http://localhost:3000/api/test/step-up-probe",
      headers: { cookie, origin: ORIGIN },
    });
    expect(noStep.status).toBe(403);
    expect((await noStep.json()).error.code).toBe("STEP_UP_REQUIRED");

    await callRoute(stepUpPost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ password: admin.password, code: totpNow(secret) }),
    });
    await prisma.session.updateMany({
      where: { userId: admin.id },
      data: { stepUpAt: new Date(Date.now() - 6 * 60 * 1000) },
    });
    const stale = await callRoute(stepUpProbe, {
      method: "POST",
      url: "http://localhost:3000/api/test/step-up-probe",
      headers: { cookie, origin: ORIGIN },
    });
    expect(stale.status).toBe(403);

    await callRoute(stepUpPost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ password: admin.password, code: totpNow(secret) }),
    });
    const fresh = await callRoute(stepUpProbe, {
      method: "POST",
      url: "http://localhost:3000/api/test/step-up-probe",
      headers: { cookie, origin: ORIGIN },
    });
    expect(fresh.status).toBe(200);
  });

  it("J18-T5 staff idle 15 min → 401; customer idle 15 min still valid; 30 → 401", async () => {
    const staff = await loginAs(support.email, undefined, { completeMfa: false });
    const { secret } = await enrollAndEnable(staff.cookie, support.id);
    await callRoute(challengePost, {
      method: "POST",
      headers: { cookie: staff.cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ code: totpNow(secret) }),
    });
    await prisma.session.updateMany({
      where: { userId: support.id },
      data: { lastSeenAt: new Date(Date.now() - 16 * 60 * 1000) },
    });
    expect(
      (
        await callRoute(meGet, {
          headers: { cookie: staff.cookie },
        })
      ).status,
    ).toBe(401);

    const pt = await loginAs(customer.email);
    await prisma.session.updateMany({
      where: { userId: customer.id },
      data: { lastSeenAt: new Date(Date.now() - 16 * 60 * 1000) },
    });
    expect((await callRoute(meGet, { headers: { cookie: pt.cookie } })).status).toBe(200);

    await prisma.session.updateMany({
      where: { userId: customer.id },
      data: { lastSeenAt: new Date(Date.now() - 31 * 60 * 1000) },
    });
    expect((await callRoute(meGet, { headers: { cookie: pt.cookie } })).status).toBe(401);
  });

  it("J18-T6 TOTP secret never appears in responses except enrol, and never in challenge body", async () => {
    const { cookie } = await loginAs(support.email, "CorrectHorseBattery!", {
      completeMfa: false,
    });
    const enroll = await callRoute(enrollPost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN },
    });
    const enrollBody = await enroll.text();
    expect(enrollBody).toMatch(/otpauth:\/\//);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: support.id } });
    const secret = decrypt(row.mfaSecretEnc!, support.id);
    expect(enrollBody).toContain(secret);

    await callRoute(verifyPost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ code: totpNow(secret) }),
    });
    const challenge = await callRoute(challengePost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ code: totpNow(secret) }),
    });
    expect(await challenge.text()).not.toContain(secret);
    const me = await callRoute(meGet, { headers: { cookie } });
    expect(await me.text()).not.toContain(secret);
  });

  it("J18-T7 CUSTOMER can use the app without MFA", async () => {
    const { cookie } = await loginAs(customer.email);
    const me = await callRoute(meGet, { headers: { cookie } });
    expect(me.status).toBe(200);
    const body = await me.json();
    expect(body.mfaCompleted).toBe(true);
    expect(body.idleTimeoutSeconds).toBe(30 * 60);
  });
});
