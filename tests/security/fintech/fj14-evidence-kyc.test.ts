import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GET as kycStatusGet } from "@/app/api/kyc/status/route";
import { POST as kycStartPost } from "@/app/api/kyc/start/route";
import { POST as kycWebhookPost } from "@/app/api/webhooks/kyc/route";
import { GET as reviewsGet } from "@/app/api/admin/kyc/reviews/route";
import { POST as decisionPost } from "@/app/api/admin/kyc/reviews/[id]/decision/route";
import { POST as accessReviewPost } from "@/app/api/admin/evidence/access-review/route";
import { collectEvidence, roleMatrix } from "@/server/evidence/exporters";
import { signKycPayload } from "@/server/kyc/workflow";
import { ACCESS_MATRIX, ROLES, STEP_UP_ACTIONS } from "@/server/policy";
import { processOnce } from "@/server/webhooks/processor";
import { callRoute } from "../../helpers/call-route";
import { findCardNumbers } from "../../helpers/card-scan";
import { ensureUser, markSessionStepUp } from "../../helpers/auth";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** FJ14 — evidence exports & KYC workflow (mock provider). */
const fx = setupSecurityFixtures();

async function kycCustomer(suffix = "") {
  const email = `fj14-${randomUUID().slice(0, 8)}${suffix}@example.test`;
  const { user, password } = await ensureUser(fx.prisma, { email, role: "CUSTOMER" });
  const account = await fx.prisma.account.create({ data: { ownerUserId: user.id, legalName: "FJ14 Synthetic", billingAddress: { line1: "NPI-CANARY-NAME Lane" } } });
  const { cookie } = await loginAs(email, password);
  return { email, account, cookie };
}
const kycHook = (body: unknown, opts: { secret?: string; timestamp?: number; header?: string | null } = {}) => {
  const raw = JSON.stringify(body);
  const header = opts.header === undefined ? signKycPayload(raw, opts.secret ?? process.env.KYC_WEBHOOK_SECRET!, opts.timestamp) : opts.header;
  return callRoute(kycWebhookPost, { method: "POST", url: "http://localhost:3000/api/webhooks/kyc", headers: { "content-type": "application/json", ...(header ? { "x-kyc-signature": header } : {}) }, body: raw });
};
async function startAndComplete(c: Awaited<ReturnType<typeof kycCustomer>>) {
  const start = await callRoute(kycStartPost, { method: "POST", url: "http://localhost:3000/api/kyc/start", headers: { cookie: c.cookie, origin: ORIGIN } });
  expect(start.status).toBe(200);
  const check = await fx.prisma.kycCheck.findFirstOrThrow({ where: { accountId: c.account.id } });
  const event = { id: randomUUID(), type: "verification.completed", providerRef: check.providerRef, created: Math.floor(Date.now() / 1000) };
  expect((await kycHook(event)).status).toBe(200);
  await processOnce({ maxEvents: 20 });
  return { check, event, startBody: await start.json() };
}
const status = async (cookie: string) => (await callRoute(kycStatusGet, { url: "http://localhost:3000/api/kyc/status", headers: { cookie } })).json();

describe("FJ14 evidence & KYC", () => {
  it("FJ14-T1 the role-matrix export is generated from the policy, not hand-written", () => {
    const rows = roleMatrix();
    expect(rows.map((r) => r.action).sort()).toEqual(Object.keys(ACCESS_MATRIX).sort());
    for (const r of rows) {
      const row = ACCESS_MATRIX[r.action as keyof typeof ACCESS_MATRIX] as Record<string, unknown>;
      for (const role of ROLES) expect((r as Record<string, unknown>)[role], `${r.action} ${role}`).toBe(row[role] === undefined ? "-" : String(row[role]));
      expect(r.stepUp).toBe(STEP_UP_ACTIONS.has(r.action as never));
    }
  });

  it("FJ14-T2 evidence exports contain no card data and no billing addresses; access review is step-up + audited", async () => {
    await kycCustomer();
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fj14-evidence-"));
    try {
      const files = await collectEvidence(dir);
      expect(files.map((f) => path.basename(f)).sort()).toEqual(["access-review.json", "audit-chain.json", "ci-security-runs.json", "reconciliation.json", "role-matrix.json", "webhook-metrics.json"]);
      const blob = files.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      expect(blob).not.toMatch(/NPI-CANARY|billingAddress|last4|brand|passwordHash|mfaSecret/);
      expect(findCardNumbers(blob)).toEqual([]);
      expect(JSON.parse(fs.readFileSync(files.find((f) => f.endsWith("audit-chain.json"))!, "utf8")).ok).toBe(true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    const adm = await loginAs(fx.users.admin1.email);
    const noStep = await callRoute(accessReviewPost, { method: "POST", url: "http://localhost:3000/api/admin/evidence/access-review", headers: { cookie: adm.cookie, origin: ORIGIN } });
    expect((await noStep.json()).error.code).toBe("STEP_UP_REQUIRED");
    await markSessionStepUp(adm.token);
    const res = await callRoute(accessReviewPost, { method: "POST", url: "http://localhost:3000/api/admin/evidence/access-review", headers: { cookie: adm.cookie, origin: ORIGIN } });
    expect(res.status).toBe(200);
    const review = await res.json();
    expect(review.staff.every((s: { role: string }) => s.role !== "CUSTOMER")).toBe(true);
    expect(Object.keys(review.staff[0]).sort()).toEqual(["active", "createdAt", "email", "lastLoginAt", "mfaEnabled", "role", "userId"]);
    expect(await fx.prisma.auditEvent.count({ where: { action: "access_review_exported", actorId: fx.users.admin1.id } })).toBeGreaterThanOrEqual(1);
  });

  it("FJ14-T3 KYC webhook: invalid signature / stale timestamp → 400 + audited; duplicate delivery → recorded once", async () => {
    const c = await kycCustomer();
    const { event } = await startAndComplete(c);
    expect((await kycHook(event)).status).toBe(200); // duplicate
    expect(await fx.prisma.webhookEvent.count({ where: { stripeEventId: `kyc:${event.id}` } })).toBe(1);
    for (const opts of [{ header: null }, { secret: "wrong-secret-value" }, { timestamp: Math.floor(Date.now() / 1000) - 900 }]) {
      const before = new Date();
      const res = await kycHook({ ...event, id: randomUUID() }, opts);
      expect(res.status).toBe(400);
      expect(await fx.prisma.auditEvent.count({ where: { action: "webhook_signature_invalid", resourceType: "kyc_webhook", at: { gte: before } } })).toBe(1);
    }
    expect((await status(c.cookie)).status).toBe("verified");
    expect(await fx.prisma.auditEvent.count({ where: { action: "kyc_status_changed", accountId: c.account.id } })).toBe(1);
  });

  it("FJ14-T4 a MANUAL_REVIEW decision requires ADMIN and a reason code; audited; customer sees only neutral status", async () => {
    const c = await kycCustomer("+kycreview");
    const { check } = await startAndComplete(c);
    expect((await fx.prisma.kycCheck.findUniqueOrThrow({ where: { id: check.id } })).status).toBe("MANUAL_REVIEW");
    const decide = (cookie: string, body: unknown) =>
      callRoute(decisionPost, { method: "POST", url: `http://localhost:3000/api/admin/kyc/reviews/${check.id}/decision`, headers: { cookie, origin: ORIGIN, "content-type": "application/json" }, params: { id: check.id }, body: JSON.stringify(body) });
    for (const email of [fx.users.support1.email, fx.users.finance1.email]) {
      expect((await decide((await loginAs(email)).cookie, { decision: "APPROVED", reasonCode: "sanctions_cleared" })).status, email).toBe(403);
    }
    const adm = await loginAs(fx.users.admin1.email);
    const queue = (await (await callRoute(reviewsGet, { url: "http://localhost:3000/api/admin/kyc/reviews", headers: { cookie: adm.cookie } })).json()).reviews;
    expect(queue.find((r: { id: string }) => r.id === check.id).reasonCodes).toEqual(["possible_sanctions_match"]);
    expect((await decide(adm.cookie, { decision: "APPROVED" })).status).toBe(400); // reason code required
    expect((await decide(adm.cookie, { decision: "APPROVED", reasonCode: "sanctions_cleared", note: "NPI-CANARY-NAME checked" })).status).toBe(200);
    const audit = await fx.prisma.auditEvent.findFirstOrThrow({ where: { action: "kyc_manual_review_decided", resourceId: check.id } });
    expect(audit.metadata).toMatchObject({ newState: "APPROVED", reasonCode: "sanctions_cleared" });
    expect(JSON.stringify(audit)).not.toContain("NPI-CANARY-NAME");
    expect((await decide(adm.cookie, { decision: "FAILED", reasonCode: "other" })).status).toBe(409);
  });

  it("FJ14-T5 customer KYC status never includes reason codes (no sanctions disclosure)", async () => {
    const review = await kycCustomer("+kycreview");
    await startAndComplete(review);
    const reviewStatus = await status(review.cookie);
    expect(reviewStatus).toEqual({ status: "pending" });
    const failed = await kycCustomer("+kycfail");
    const { startBody } = await startAndComplete(failed);
    expect(startBody.hostedUrl).toMatch(/^http:\/\/localhost:3000\/kyc\/mock\?ref=kyc_mock_/);
    const failedStatus = await status(failed.cookie);
    expect(failedStatus).toEqual({ status: "needs_more_information" });
    expect(JSON.stringify([reviewStatus, failedStatus, startBody])).not.toMatch(/sanction|document_unreadable|reason/i);
  });
});
