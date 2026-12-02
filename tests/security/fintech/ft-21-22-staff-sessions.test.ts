import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { GET as meGet } from "@/app/api/me/route";
import { PATCH as patchUser } from "@/app/api/admin/users/[id]/route";
import { POST as mfaResetPost } from "@/app/api/admin/users/[id]/mfa-reset/route";
import { ACCESS_MATRIX, STEP_UP_ACTIONS } from "@/server/policy";
import { idleTimeoutMsForRole, hashToken, ABSOLUTE_TTL_MS } from "@/server/auth/session";
import { callRoute } from "../../helpers/call-route";
import { cookieHeader, ensureUser, markSessionStepUp } from "../../helpers/auth";
import { discoverRoutes, callDiscovered } from "../../helpers/routes";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** FJ5 — staff MFA, step-up & sessions (docs/fintech/07 §3 rules 4–5, docs/fintech/09 §3). */
const fx = setupSecurityFixtures();

const patch = (id: string, body: unknown, cookie: string) =>
  callRoute(patchUser, {
    method: "PATCH",
    url: `http://localhost:3000/api/admin/users/${id}`,
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    params: { id },
    body: JSON.stringify(body),
  });

async function freshStaff(role: "SUPPORT" | "FINANCE" | "ADMIN", tag: string) {
  const email = `${tag}-${randomUUID().slice(0, 8)}@sec.example.test`;
  return (await ensureUser(fx.prisma, { email, role })).user;
}

describe("FT-21 / FJ5 staff MFA, step-up, sessions", () => {
  it("FT-21 FJ5-T1 staff without completed MFA → every /api/support|finance|admin route is 403 MFA_REQUIRED", async () => {
    const routes = await discoverRoutes(["support", "finance", "admin"]);
    expect(routes.length).toBeGreaterThan(0);
    for (const staff of [fx.users.support1, fx.users.finance1, fx.users.admin1]) {
      const { cookie } = await loginAs(staff.email, undefined, { completeMfa: false });
      for (const r of routes) {
        for (const method of r.methods) {
          const res = await callDiscovered(r, method, cookie);
          expect(res.status, `${staff.email} ${method} ${r.route}`).toBe(403);
          expect((await res.json()).error.code, `${method} ${r.route}`).toBe("MFA_REQUIRED");
        }
      }
    }
  });

  it("FJ5-T2 every step-up action route: no step-up or step-up older than 5 min → 403 STEP_UP_REQUIRED", async () => {
    const routes = (await discoverRoutes(["support", "finance", "admin"])).filter(
      (r) => r.action && STEP_UP_ACTIONS.has(r.action as never),
    );
    expect(routes.length).toBeGreaterThan(0);
    for (const r of routes) {
      const row = ACCESS_MATRIX[r.action as keyof typeof ACCESS_MATRIX] as Record<string, unknown>;
      // eslint-disable-next-line security/detect-object-injection -- keys are HTTP method names / typed matrix rows
      const role = (["FINANCE", "ADMIN", "SUPPORT"] as const).find((x) => row[x] !== undefined)!;
      const staff = await freshStaff(role, "stepup");
      const { cookie, token } = await loginAs(staff.email);
      for (const method of r.methods) {
        const none = await callDiscovered(r, method, cookie);
        expect((await none.json()).error.code, `${method} ${r.route} (no step-up)`).toBe("STEP_UP_REQUIRED");
      }
      await fx.prisma.session.update({
        where: { tokenHash: hashToken(token) },
        data: { stepUpAt: new Date(Date.now() - 5 * 60 * 1000 - 1000) },
      });
      for (const method of r.methods) {
        const stale = await callDiscovered(r, method, cookie);
        expect((await stale.json()).error.code, `${method} ${r.route} (stale)`).toBe("STEP_UP_REQUIRED");
      }
    }
  });

  it("FT-22 FJ5-T3 demote FIN while logged in → that session is gone (401); role_changed audited", async () => {
    const fin = await freshStaff("FINANCE", "demote");
    const victim = await loginAs(fin.email);
    expect((await callRoute(meGet, { headers: { cookie: victim.cookie } })).status).toBe(200);

    const admin = await loginAs(fx.users.admin1.email);
    await markSessionStepUp(admin.token);
    const res = await patch(fin.id, { role: "SUPPORT" }, admin.cookie);
    expect(res.status).toBe(200);

    expect((await callRoute(meGet, { headers: { cookie: victim.cookie } })).status).toBe(401);
    expect(await fx.prisma.session.count({ where: { userId: fin.id } })).toBe(0);
    const audit = await fx.prisma.auditEvent.findFirstOrThrow({
      where: { action: "role_changed", resourceId: fin.id },
      orderBy: { at: "desc" },
    });
    expect(audit.metadata).toMatchObject({ previousState: "FINANCE", newState: "SUPPORT" });
    expect(audit.actorId).toBe(fx.users.admin1.id);
  });

  it("FT-22 FJ5-T4 deactivated user → next request 401; user_deactivated audited", async () => {
    const sup = await freshStaff("SUPPORT", "deact");
    const victim = await loginAs(sup.email);
    const admin = await loginAs(fx.users.admin1.email);
    await markSessionStepUp(admin.token);
    expect((await patch(sup.id, { isActive: false }, admin.cookie)).status).toBe(200);
    expect((await callRoute(meGet, { headers: { cookie: victim.cookie } })).status).toBe(401);
    expect(
      await fx.prisma.auditEvent.count({ where: { action: "user_deactivated", resourceId: sup.id } }),
    ).toBe(1);
  });

  it("FJ5-T4b admins never change themselves (403, audited); customer roles never change (400)", async () => {
    const admin = await loginAs(fx.users.admin1.email);
    await markSessionStepUp(admin.token);
    const self = await patch(fx.users.admin1.id, { role: "FINANCE" }, admin.cookie);
    expect(self.status).toBe(403);
    expect(
      await fx.prisma.auditEvent.count({
        where: { action: "access_denied", actorId: fx.users.admin1.id, resourceId: fx.users.admin1.id },
      }),
    ).toBeGreaterThan(0);
    const selfReset = await callRoute(mfaResetPost, {
      method: "POST",
      url: `http://localhost:3000/api/admin/users/${fx.users.admin1.id}/mfa-reset`,
      headers: { cookie: admin.cookie, origin: ORIGIN },
      params: { id: fx.users.admin1.id },
    });
    expect(selfReset.status).toBe(403);

    const toStaff = await patch(fx.users.customerC.id, { role: "ADMIN" }, admin.cookie);
    expect(toStaff.status).toBe(400);
    expect((await fx.prisma.user.findUniqueOrThrow({ where: { id: fx.users.customerC.id } })).role).toBe("CUSTOMER");

    const finance = await loginAs(fx.users.finance1.email);
    await markSessionStepUp(finance.token);
    expect((await patch(fx.users.support1.id, { isActive: false }, finance.cookie)).status).toBe(403);
  });

  it("FJ5-T5 idle timeouts: staff 15 min, customer 30 min; absolute 8 h", async () => {
    expect(idleTimeoutMsForRole("SUPPORT")).toBe(15 * 60 * 1000);
    expect(idleTimeoutMsForRole("FINANCE")).toBe(15 * 60 * 1000);
    expect(idleTimeoutMsForRole("ADMIN")).toBe(15 * 60 * 1000);
    expect(idleTimeoutMsForRole("CUSTOMER")).toBe(30 * 60 * 1000);
    expect(ABSOLUTE_TTL_MS).toBe(8 * 60 * 60 * 1000);

    const idleCheck = async (email: string, idleMin: number) => {
      const s = await loginAs(email);
      await fx.prisma.session.update({
        where: { tokenHash: hashToken(s.token) },
        data: { lastSeenAt: new Date(Date.now() - idleMin * 60 * 1000) },
      });
      return (await callRoute(meGet, { headers: { cookie: cookieHeader(s.token) } })).status;
    };
    expect(await idleCheck(fx.users.finance2.email, 14)).toBe(200);
    expect(await idleCheck(fx.users.finance2.email, 16)).toBe(401);
    expect(await idleCheck(fx.users.customerB.email, 16)).toBe(200);
    expect(await idleCheck(fx.users.customerB.email, 31)).toBe(401);

    const abs = await loginAs(fx.users.customerB.email);
    await fx.prisma.session.update({
      where: { tokenHash: hashToken(abs.token) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await callRoute(meGet, { headers: { cookie: abs.cookie } })).status).toBe(401);
  });
});
