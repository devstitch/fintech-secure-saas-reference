import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as subscriptionGet } from "@/app/api/billing/subscription/route";
import { GET as invoicesGet } from "@/app/api/billing/invoices/route";
import { POST as portalPost } from "@/app/api/billing/portal-session/route";
import { processOnce } from "@/server/webhooks/processor";
import { callRoute } from "../../helpers/call-route";
import { FakeStripe } from "../../helpers/fake-stripe";
import { linkedCustomer } from "../../helpers/billing-fixtures";
import { discoverRoutes } from "../../helpers/routes";
import { postSignedEvent, stripeEvent } from "../../helpers/webhooks";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** FJ10 — customer billing APIs & Customer Portal (FT-17). */
const fx = setupSecurityFixtures();
let fake: FakeStripe;
beforeEach(() => {
  fake = new FakeStripe().install();
});
afterEach(() => FakeStripe.reset());

async function payingCustomer(tag: string) {
  const c = await linkedCustomer(fx.prisma, fake, tag);
  const pm = fake.put({ id: fake.id("pm"), object: "payment_method", card: { brand: "mastercard", last4: "4444", exp_month: 1, exp_year: 2032 } });
  const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active", default_payment_method: pm.id });
  const inv = fake.invoice({ customer: c.customerId, parent: { subscription_details: { subscription: sub.id } } });
  await postSignedEvent(stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" }));
  await postSignedEvent(stripeEvent("invoice.paid", { id: inv.id, object: "invoice" }));
  await processOnce({ maxEvents: 50 });
  const session = await loginAs(c.email, c.password);
  return { ...c, sub, inv, cookie: session.cookie };
}

const get = (handler: typeof subscriptionGet, url: string, cookie: string) =>
  callRoute(handler, { url: `http://localhost:3000${url}`, headers: { cookie } });

describe("FT-17 / FJ10 customer billing", () => {
  it("FT-17 FJ10-T1 customer billing routes take no account id: CU-A only ever sees CU-A", async () => {
    const a = await payingCustomer("fj10a");
    const b = await payingCustomer("fj10b");
    const subA = await (await get(subscriptionGet, "/api/billing/subscription", a.cookie)).json();
    const invA = (await (await get(invoicesGet, "/api/billing/invoices", a.cookie)).json()) as { invoices: Array<{ id: string }> };
    const subB = await (await get(subscriptionGet, "/api/billing/subscription", b.cookie)).json();
    expect(subA.subscription.planCode).toBe(a.plan.code);
    expect(subB.subscription.planCode).toBe(b.plan.code);
    const ownInvoiceIds = (await fx.prisma.invoice.findMany({ where: { accountId: a.account.id } })).map((i) => i.id);
    expect(invA.invoices.map((i) => i.id).sort()).toEqual(ownInvoiceIds.sort());
    expect(JSON.stringify([subA, invA])).not.toContain(b.account.id);

    // Structural guarantee: no customer billing route has a path parameter, and query/body
    // account ids are ignored (strict schemas reject unknown keys).
    const routes = await discoverRoutes(["billing"]);
    expect(routes.map((r) => r.route).filter((r) => r.includes("["))).toEqual([]);
    const probe = await callRoute(subscriptionGet, { url: `http://localhost:3000/api/billing/subscription?accountId=${b.account.id}`, headers: { cookie: a.cookie } });
    expect((await probe.json()).subscription.planCode).toBe(a.plan.code);
  });

  it("FJ10-T2 response key sets match the customer DTO; no Stripe objects or ids passed through", async () => {
    const a = await payingCustomer("fj10t2");
    const sub = await (await get(subscriptionGet, "/api/billing/subscription", a.cookie)).json();
    expect(Object.keys(sub).sort()).toEqual(["card", "entitlement", "graceUntil", "paymentFailure", "subscription"]);
    expect(sub).toMatchObject({ entitlement: "ACTIVE", card: { brand: "mastercard", last4: "4444", expMonth: 1, expYear: 2032 } });
    const { invoices } = (await (await get(invoicesGet, "/api/billing/invoices", a.cookie)).json()) as { invoices: Array<Record<string, unknown>> };
    expect(Object.keys(invoices[0]!).sort()).toEqual(["amountDueCents", "amountPaidCents", "currency", "date", "hostedInvoiceUrl", "id", "periodEnd", "periodStart", "status"]);
    const blob = JSON.stringify([sub, invoices]);
    expect(blob).not.toMatch(/cus_|sub_|in_|pi_|pm_|price_|"object":/);
    const res = await get(subscriptionGet, "/api/billing/subscription", a.cookie);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("FJ10-T3 portal session uses the caller's own cus_ only; return URL from APP_ORIGIN; audited", async () => {
    const a = await payingCustomer("fj10t3");
    const res = await callRoute(portalPost, { method: "POST", url: "http://localhost:3000/api/billing/portal-session", headers: { cookie: a.cookie, origin: ORIGIN } });
    expect(res.status).toBe(200);
    expect((await res.json()).url).toMatch(/^https:\/\/billing\.stripe\.com\//);
    const call = fake.writes(/billing_portal\/sessions/)[0]!;
    expect(call.form.customer).toBe(a.customerId);
    expect(call.form.return_url).toBe("http://localhost:3000/billing");
    expect(await fx.prisma.auditEvent.count({ where: { action: "billing_portal_opened", accountId: a.account.id } })).toBe(1);
  });

  it("FJ10-T4 staff roles calling customer billing routes → 403; unauthenticated → 401", async () => {
    for (const staff of [fx.users.support1, fx.users.finance1, fx.users.admin1]) {
      const { cookie } = await loginAs(staff.email);
      expect((await get(subscriptionGet, "/api/billing/subscription", cookie)).status, staff.email).toBe(403);
      expect((await get(invoicesGet, "/api/billing/invoices", cookie)).status, staff.email).toBe(403);
      const portal = await callRoute(portalPost, { method: "POST", url: "http://localhost:3000/api/billing/portal-session", headers: { cookie, origin: ORIGIN } });
      expect(portal.status, staff.email).toBe(403);
    }
    expect((await callRoute(subscriptionGet, { url: "http://localhost:3000/api/billing/subscription" })).status).toBe(401);
    expect(fake.writes()).toHaveLength(0);
  });
});
