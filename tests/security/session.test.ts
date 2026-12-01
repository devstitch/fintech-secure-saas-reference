import { describe, expect, it } from "vitest";
import { GET as meGet } from "@/app/api/me/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { callRoute } from "../helpers/call-route";
import { cookieHeader, ensureUser } from "../helpers/auth";
import { ORIGIN, loginAs, setupSecurityFixtures } from "./helpers/fixtures";
import { createSession, hashToken } from "@/server/auth/session";

const fx = setupSecurityFixtures();

describe("AC session", () => {
  it("AC-15 session cookie after logout or expiry → 401", async () => {
    const { cookie, token } = await loginAs(fx.users.customerA.email);
    await callRoute(logoutPost, {
      method: "POST",
      headers: { cookie, origin: ORIGIN },
    });
    const afterLogout = await callRoute(meGet, { headers: { cookie } });
    expect(afterLogout.status).toBe(401);

    const { token: fresh } = await createSession({ userId: fx.users.customerA.id });
    await fx.prisma.session.update({
      where: { tokenHash: hashToken(fresh) },
      data: {
        expiresAt: new Date(Date.now() - 1000),
        lastSeenAt: new Date(Date.now() - 60 * 60 * 1000),
      },
    });
    const expired = await callRoute(meGet, {
      headers: { cookie: cookieHeader(fresh) },
    });
    expect(expired.status).toBe(401);
    void token;
  });

  it("AC-16 20+ failed logins from one IP → 429 with generic message", async () => {
    const messages = new Set<string>();
    let saw429 = false;
    for (let i = 0; i < 25; i++) {
      const res = await callRoute(loginPost, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          "x-forwarded-for": "203.0.113.50",
        },
        body: JSON.stringify({
          email: `fail${i}@sec.example.test`,
          password: "WrongPassword!!!!",
        }),
      });
      const body = await res.json();
      messages.add(body.error?.message ?? "");
      if (res.status === 429) {
        saw429 = true;
        expect(body.error.code).toBe("RATE_LIMITED");
        break;
      }
      expect([401, 429]).toContain(res.status);
    }
    expect(saw429).toBe(true);
    for (const m of messages) {
      expect(m.toLowerCase()).not.toMatch(/user not found|invalid password|no such/i);
    }
  });

  it("AC-21 deactivated user keeps using existing session → 401", async () => {
    const email = "deactivated@sec.example.test";
    const { user } = await ensureUser(fx.prisma, { email, role: "CUSTOMER" });
    await fx.prisma.user.update({
      where: { id: user.id },
      data: { isActive: true },
    });
    const { token } = await createSession({ userId: user.id });
    await fx.prisma.user.update({
      where: { id: user.id },
      data: { isActive: false },
    });
    const res = await callRoute(meGet, {
      headers: { cookie: cookieHeader(token) },
    });
    expect(res.status).toBe(401);
  });
});
