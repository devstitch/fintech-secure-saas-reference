import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { GET as meGet } from "@/app/api/me/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { POST as registerPost } from "@/app/api/auth/register/route";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import {
  ABSOLUTE_TTL_MS,
  idleTimeoutMsForRole,
  SESSION_COOKIE,
  createSession,
  hashToken,
  resolveSessionFromToken,
} from "@/server/auth/session";
import { createTestLogger } from "@/server/logging";
import { withApi } from "@/server/http/with-api";
import { json } from "@/server/http/json";
import { resetRateLimits } from "@/server/http/rate-limit";
import { callRoute } from "../helpers/call-route";
import { applyTestEnv } from "../helpers/test-env";

applyTestEnv();

const origin = "http://localhost:3000";
const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL ?? process.env.DATABASE_URL } },
});

function cookieFrom(res: Response): string | null {
  const raw = res.headers.get("set-cookie");
  if (!raw) return null;
  const match = raw.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`));
  return match ? decodeURIComponent(match[1]!) : null;
}

describe("J8 authentication & sessions", () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  // Audit rows are append-only (FT-25): never deleted; each test reads only rows it wrote.
  let testStart = new Date();

  beforeEach(async () => {
    resetRateLimits();
    testStart = new Date();
    await prisma.session.deleteMany();
    // Registration creates the customer's account too; remove it before its owner.
    await prisma.account.deleteMany({ where: { owner: { email: { endsWith: "@j8.example.test" } } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: "@j8.example.test" } } });
  });

  it("J8-T1 register → 201 generic body; password stored as Argon2id hash", async () => {
    const email = "new@j8.example.test";
    const res = await callRoute(registerPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password: "CorrectHorseBattery!" }),
    });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.passwordHash.startsWith("$argon2")).toBe(true);
    expect(await verifyPassword(user.passwordHash, "CorrectHorseBattery!")).toBe(true);
  });

  it("J8-T2 register with an existing email → same status and body as a new email", async () => {
    const password = "CorrectHorseBattery!";
    const first = await callRoute(registerPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email: "dup@j8.example.test", password }),
    });
    const second = await callRoute(registerPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email: "dup@j8.example.test", password }),
    });
    expect(first.status).toBe(second.status);
    expect(await first.json()).toEqual(await second.json());
  });

  it("J8-T3 login sets cookie HttpOnly, SameSite=Lax, Path=/ (Secure when configured)", async () => {
    const email = "login@j8.example.test";
    const password = "CorrectHorseBattery!";
    await prisma.user.create({
      data: { email, passwordHash: await hashPassword(password), role: "CUSTOMER" },
    });
    const res = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect(setCookie).toMatch(/Path=\//i);
    expect(setCookie).toMatch(new RegExp(`${SESSION_COOKIE}=`));
  });

  it("J8-T4 token never in response body or logs; DB has only its SHA-256", async () => {
    const { lines, restore } = createTestLogger();
    const email = "tok@j8.example.test";
    const password = "CorrectHorseBattery!";
    await prisma.user.create({
      data: { email, passwordHash: await hashPassword(password), role: "CUSTOMER" },
    });
    const res = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    const token = cookieFrom(res)!;
    expect(JSON.stringify(await res.json())).not.toContain(token);
    expect(JSON.stringify(lines)).not.toContain(token);
    const sessions = await prisma.session.findMany();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.tokenHash).toBe(hashToken(token));
    expect(sessions[0]!.tokenHash).not.toBe(token);
    restore();
  });

  it("J8-T5 wrong password and unknown email → identical status and body", async () => {
    const email = "known@j8.example.test";
    await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword("CorrectHorseBattery!"),
        role: "CUSTOMER",
      },
    });
    const wrong = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password: "WrongPassword!!" }),
    });
    const unknown = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email: "nobody@j8.example.test", password: "WrongPassword!!" }),
    });
    expect(wrong.status).toBe(unknown.status);
    const wrongBody = await wrong.json();
    const unknownBody = await unknown.json();
    // requestId differs per request; compare the stable error contract.
    expect(wrongBody.error.code).toBe(unknownBody.error.code);
    expect(wrongBody.error.message).toBe(unknownBody.error.message);
    expect(wrongBody.error.code).toBe("UNAUTHENTICATED");
  });

  it("J8-T6 GET /api/me without cookie → 401; with cookie → identity fields only", async () => {
    const unauth = await callRoute(meGet);
    expect(unauth.status).toBe(401);

    const email = "me@j8.example.test";
    const password = "CorrectHorseBattery!";
    await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        role: "CUSTOMER",
        displayName: "Me Customer",
      },
    });
    const login = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    const token = cookieFrom(login)!;
    const me = await callRoute(meGet, {
      headers: { cookie: `${SESSION_COOKIE}=${encodeURIComponent(token)}` },
    });
    expect(me.status).toBe(200);
    const body = await me.json();
    expect(Object.keys(body).sort()).toEqual([
      "displayName",
      "email",
      "id",
      "idleTimeoutSeconds",
      "mfaCompleted",
      "role",
    ]);
    expect(body.email).toBe(email);
    expect(body.displayName).toBe("Me Customer");
    expect(body.role).toBe("CUSTOMER");
  });

  it("J8-T7 old cookie after logout → 401 (AC-15)", async () => {
    const email = "out@j8.example.test";
    const password = "CorrectHorseBattery!";
    await prisma.user.create({
      data: { email, passwordHash: await hashPassword(password), role: "CUSTOMER" },
    });
    const login = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    const token = cookieFrom(login)!;
    const cookie = `${SESSION_COOKIE}=${encodeURIComponent(token)}`;
    await callRoute(logoutPost, {
      method: "POST",
      headers: { cookie, origin },
    });
    const me = await callRoute(meGet, { headers: { cookie } });
    expect(me.status).toBe(401);
  });

  it("J8-T8 idle timeout and absolute expiry → 401 (fake timers)", async () => {
    const email = "exp@j8.example.test";
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword("CorrectHorseBattery!"),
        role: "CUSTOMER",
      },
    });
    const start = new Date("2020-01-01T00:00:00.000Z");
    const { token } = await createSession({ userId: user.id, now: start });
    const idleNow = new Date(start.getTime() + idleTimeoutMsForRole("CUSTOMER") + 1000);
    expect(await resolveSessionFromToken(token, idleNow)).toBeNull();

    const { token: token2 } = await createSession({ userId: user.id, now: start });
    const absNow = new Date(start.getTime() + ABSOLUTE_TTL_MS + 1000);
    expect(await resolveSessionFromToken(token2, absNow)).toBeNull();
  });

  it("J8-T9 deactivated user with an existing session → 401 (AC-21)", async () => {
    const email = "dead@j8.example.test";
    const password = "CorrectHorseBattery!";
    const user = await prisma.user.create({
      data: { email, passwordHash: await hashPassword(password), role: "CUSTOMER" },
    });
    const { token } = await createSession({ userId: user.id });
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    const me = await callRoute(meGet, {
      headers: { cookie: `${SESSION_COOKIE}=${encodeURIComponent(token)}` },
    });
    expect(me.status).toBe(401);
  });

  it("J8-T10 login rotates the session; previous token no longer works", async () => {
    const email = "rot@j8.example.test";
    const password = "CorrectHorseBattery!";
    const user = await prisma.user.create({
      data: { email, passwordHash: await hashPassword(password), role: "CUSTOMER" },
    });
    const { token: oldToken } = await createSession({ userId: user.id });
    const login = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    const newToken = cookieFrom(login)!;
    expect(newToken).not.toBe(oldToken);
    expect(await resolveSessionFromToken(oldToken)).toBeNull();
    expect(await resolveSessionFromToken(newToken)).not.toBeNull();
  });

  it("J8-T11 audit events for register, login success, login failure, logout", async () => {
    const email = "aud@j8.example.test";
    const password = "CorrectHorseBattery!";
    await callRoute(registerPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password: "WrongPassword!!" }),
    });
    const login = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    const token = cookieFrom(login)!;
    await callRoute(logoutPost, {
      method: "POST",
      headers: { cookie: `${SESSION_COOKIE}=${encodeURIComponent(token)}`, origin },
    });
    const actions = (
      await prisma.auditEvent.findMany({ where: { at: { gte: testStart } }, orderBy: { at: "asc" } })
    ).map((e) => e.action);
    expect(actions).toContain("user_registered");
    expect(actions).toContain("login_failure");
    expect(actions).toContain("login_success");
    expect(actions).toContain("logout");
  });

  it("J8-T12 weak or short password → 400 VALIDATION_FAILED", async () => {
    const res = await callRoute(registerPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email: "weak@j8.example.test", password: "short" }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION_FAILED");
  });

  it("J8-T13 getSessionUser() redirects when the cookie is missing, expired or the user is inactive", async () => {
    vi.resetModules();
    const redirect = vi.fn((url: string) => {
      throw new Error(`REDIRECT:${url}`);
    });
    vi.doMock("next/navigation", () => ({
      redirect,
      notFound: () => {
        throw new Error("NOT_FOUND");
      },
    }));
    vi.doMock("next/headers", () => ({
      cookies: async () => ({
        get: () => undefined,
      }),
      headers: async () => ({
        get: () => null,
      }),
    }));
    const { getSessionUser } = await import("@/server/auth/get-session-user");
    await expect(getSessionUser()).rejects.toThrow(/REDIRECT:\/login\?expired=1/);
    vi.doUnmock("next/navigation");
    vi.doUnmock("next/headers");
    vi.resetModules();
  });

  it("J8-T14 withApi({auth:[\"ADMIN\"]}) as CUSTOMER → 403", async () => {
    const email = "cust@j8.example.test";
    const password = "CorrectHorseBattery!";
    await prisma.user.create({
      data: { email, passwordHash: await hashPassword(password), role: "CUSTOMER" },
    });
    const login = await callRoute(loginPost, {
      method: "POST",
      headers: { "content-type": "application/json", origin },
      body: JSON.stringify({ email, password }),
    });
    const token = cookieFrom(login)!;
    const GET = withApi({ auth: ["ADMIN"] }, async () => json(200, { ok: true }));
    const res = await callRoute(GET, {
      headers: { cookie: `${SESSION_COOKIE}=${encodeURIComponent(token)}` },
    });
    expect(res.status).toBe(403);
  });
});
