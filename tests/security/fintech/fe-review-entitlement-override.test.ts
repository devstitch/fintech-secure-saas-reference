import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as overridePost } from "@/app/api/admin/accounts/[id]/entitlement-override/route";
import { callRoute } from "../../helpers/call-route";
import { markSessionStepUp } from "../../helpers/auth";
import { FakeStripe } from "../../helpers/fake-stripe";
import { linkedCustomer } from "../../helpers/billing-fixtures";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** POST /api/admin/accounts/[id]/entitlement-override (docs/fintech/14, 07: ADMIN, step-up, reason, expiry). */
const fx = setupSecurityFixtures();
let fake: FakeStripe;
beforeEach(() => {
  fake = new FakeStripe().install();
});
afterEach(() => FakeStripe.reset());

const body = () => ({
  state: "ACTIVE",
  reason: "Customer confirmed bank transfer; restoring access while it clears.",
  expiresAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
});

const post = (cookie: string, id: string, payload: unknown = body()) =>
  callRoute(overridePost, {
    method: "POST",
    url: `http://localhost:3000/api/admin/accounts/${id}/entitlement-override`,
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    params: { id },
    body: JSON.stringify(payload),
  });

describe("Entitlement override (FrontendDevelop review)", () => {
  it("FE-R2-T1 only ADMIN with step-up; audit records the real previous state and no reason text", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "feovr1");
    await fx.prisma.account.update({ where: { id: c.account.id }, data: { entitlement: "SUSPENDED" } });

    for (const staff of [fx.users.support1, fx.users.finance1]) {
      const s = await loginAs(staff.email);
      await markSessionStepUp(s.token);
      expect((await post(s.cookie, c.account.id)).status, staff.email).toBe(403);
    }

    const admin = await loginAs(fx.users.admin1.email);
    const noStepUp = await post(admin.cookie, c.account.id);
    expect(noStepUp.status).toBe(403);
    expect((await noStepUp.json()).error.code).toMatch(/STEP_UP/);

    await markSessionStepUp(admin.token);
    const ok = await post(admin.cookie, c.account.id);
    expect(ok.status).toBe(200);
    const acct = await fx.prisma.account.findUniqueOrThrow({ where: { id: c.account.id } });
    expect(acct.overrideState).toBe("ACTIVE");

    const ev = await fx.prisma.auditEvent.findFirstOrThrow({
      where: { action: "entitlement_manual_override", accountId: c.account.id },
      orderBy: { at: "desc" },
    });
    expect(ev.metadata).toMatchObject({ previousState: "SUSPENDED", newState: "ACTIVE" });
    expect(JSON.stringify(ev.metadata)).not.toContain("bank transfer"); // A7: notes never audited

    // A second override while the first is live records the overridden (effective) state.
    const again = await post(admin.cookie, c.account.id, { ...body(), state: "SUSPENDED" });
    expect(again.status).toBe(200);
    const ev2 = await fx.prisma.auditEvent.findFirstOrThrow({
      where: { action: "entitlement_manual_override", accountId: c.account.id },
      orderBy: { at: "desc" },
    });
    expect(ev2.metadata).toMatchObject({ previousState: "ACTIVE", newState: "SUSPENDED" });
  });

  it("FE-R2-T2 unknown account → 404 and nothing audited", async () => {
    const admin = await loginAs(fx.users.admin1.email);
    await markSessionStepUp(admin.token);
    const id = "00000000-0000-4000-8000-0000000000aa";
    expect((await post(admin.cookie, id)).status).toBe(404);
    expect(await fx.prisma.auditEvent.count({ where: { action: "entitlement_manual_override", resourceId: id, result: "success" } })).toBe(0);
  });
});
