import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as searchPost } from "@/app/api/support/customers/search/route";
import { GET as supportView } from "@/app/api/support/customers/[id]/route";
import { POST as supportCancel } from "@/app/api/support/customers/[id]/cancel/route";
import { GET as financeView } from "@/app/api/finance/customers/[id]/route";
import { GET as paymentsGet } from "@/app/api/finance/payments/route";
import { POST as cancelNowPost } from "@/app/api/finance/customers/[id]/cancel-now/route";
import { POST as reconPost } from "@/app/api/finance/exports/reconciliation/route";
import { createTestLogger } from "@/server/logging";
import { processOnce } from "@/server/webhooks/processor";
import { callRoute } from "../../helpers/call-route";
import { markSessionStepUp } from "../../helpers/auth";
import { FakeStripe } from "../../helpers/fake-stripe";
import { linkedCustomer } from "../../helpers/billing-fixtures";
import { callDiscovered, discoverRoutes } from "../../helpers/routes";
import { postSignedEvent, stripeEvent } from "../../helpers/webhooks";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** FJ11 — Support & Finance APIs (FT-18, FT-23; P10, P12). */
const fx = setupSecurityFixtures();
let fake: FakeStripe;
beforeEach(() => {
  fake = new FakeStripe().install();
});
afterEach(() => FakeStripe.reset());

async function customerWithHistory(tag: string) {
  const c = await linkedCustomer(fx.prisma, fake, tag);
  await fx.prisma.account.update({ where: { id: c.account.id }, data: { billingAddress: { line1: "NPI-CANARY-NAME 1 Example St", country: "US" } } });
  const pm = fake.put({ id: fake.id("pm"), object: "payment_method", card: { brand: "visa", last4: "1881", exp_month: 2, exp_year: 2033 } });
  const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active", default_payment_method: pm.id });
  const inv = fake.invoice({ customer: c.customerId, amount_paid: 1900, parent: { subscription_details: { subscription: sub.id } } });
  await postSignedEvent(stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" }));
  await postSignedEvent(stripeEvent("invoice.paid", { id: inv.id, object: "invoice" }));
  await processOnce({ maxEvents: 50 });
  return { ...c, sub, inv };
}
const getWith = (handler: typeof supportView, url: string, cookie: string, params?: Record<string, string>) =>
  callRoute(handler, { url: `http://localhost:3000${url}`, headers: { cookie }, params });
const postWith = (handler: typeof searchPost, url: string, cookie: string, body: unknown, params?: Record<string, string>) =>
  callRoute(handler, { method: "POST", url: `http://localhost:3000${url}`, headers: { cookie, origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify(body), params });

describe("FT-18 / FT-23 / FJ11 staff APIs", () => {
  it("FT-18 FJ11-T1 SUPPORT calling every finance route → 403; the Support DTO lacks finance fields", async () => {
    const c = await customerWithHistory("fj11t1");
    const sup = await loginAs(fx.users.support1.email);
    await markSessionStepUp(sup.token); // even with step-up, the role is refused
    for (const r of await discoverRoutes(["finance"])) {
      for (const m of r.methods) {
        const res = await callDiscovered(r, m, sup.cookie);
        expect(res.status, `${m} ${r.route}`).toBe(403);
        expect((await res.json()).error.code).toBe("FORBIDDEN");
      }
    }
    const view = await (await getWith(supportView, `/api/support/customers/${c.account.id}`, sup.cookie, { id: c.account.id })).json();
    expect(view.card).toEqual({ brand: "visa", last4: "1881" });
    const blob = JSON.stringify(view);
    for (const forbidden of ["billingAddress", "NPI-CANARY-NAME", "amountPaidCents", "amountDueCents", "hostedInvoiceUrl", "stripeCustomerId", "expMonth"]) {
      expect(blob, forbidden).not.toContain(forbidden);
    }
    expect(Object.keys(view.invoices[0]).sort()).toEqual(["date", "id", "status"]);
  });

  it("FT-23 FJ11-T2 unauthenticated and CUSTOMER calls to every staff route → 401 / 403 with generic bodies", async () => {
    const cust = await loginAs(fx.users.customerA.email);
    const routes = await discoverRoutes(["support", "finance", "admin"]);
    expect(routes.length).toBeGreaterThanOrEqual(10);
    for (const r of routes) {
      for (const m of r.methods) {
        const anon = await callDiscovered(r, m);
        expect(anon.status, `anon ${m} ${r.route}`).toBe(401);
        const anonBody = await anon.json();
        expect(Object.keys(anonBody.error).sort()).toEqual(["code", "message", "requestId"]);
        const asCustomer = await callDiscovered(r, m, cust.cookie);
        expect([403, 404], `customer ${m} ${r.route}`).toContain(asCustomer.status);
        const body = await asCustomer.json();
        expect(Object.keys(body.error).sort()).toEqual(["code", "message", "requestId"]);
        expect(body.error.message).toMatch(/^(Forbidden|Resource not found)$/);
      }
    }
  });

  it("FJ11-T3 every staff read writes financial_details_viewed before returning; audit failure → no data", async () => {
    const c = await customerWithHistory("fj11t3");
    const sup = await loginAs(fx.users.support1.email);
    const fin = await loginAs(fx.users.finance1.email);
    const count = () => fx.prisma.auditEvent.count({ where: { action: "financial_details_viewed", accountId: c.account.id } });
    const before = await count();
    expect((await getWith(supportView, `/api/support/customers/${c.account.id}`, sup.cookie, { id: c.account.id })).status).toBe(200);
    const finView = await getWith(financeView, `/api/finance/customers/${c.account.id}`, fin.cookie, { id: c.account.id });
    expect(finView.status).toBe(200);
    expect((await finView.json()).billingAddress).toMatchObject({ country: "US" });
    expect(await count()).toBe(before + 2);
    const listBefore = await fx.prisma.auditEvent.count({ where: { action: "financial_details_viewed", resourceType: "invoice_list" } });
    expect((await getWith(paymentsGet, "/api/finance/payments?size=100", fin.cookie)).status).toBe(200);
    expect((await getWith(paymentsGet, "/api/finance/payments?size=101", fin.cookie)).status).toBe(400);
    expect(await fx.prisma.auditEvent.count({ where: { action: "financial_details_viewed", resourceType: "invoice_list" } })).toBe(listBefore + 1);

    // Audit cannot be written → the read fails closed: no customer data leaves the server.
    await fx.prisma.$executeRawUnsafe(`REVOKE INSERT ON TABLE "AuditEvent" FROM sf_app`);
    try {
      const res = await getWith(financeView, `/api/finance/customers/${c.account.id}`, fin.cookie, { id: c.account.id });
      expect(res.status).toBe(500);
      const text = await res.text();
      expect(text).not.toMatch(/NPI-CANARY-NAME|1881|legalName|billingAddress/);
    } finally {
      await fx.prisma.$executeRawUnsafe(`GRANT INSERT ON TABLE "AuditEvent" TO sf_app`);
    }
  });

  it("FJ11-T4 reconciliation CSV needs step-up; header has no card or address columns; CSV-injection safe", async () => {
    await customerWithHistory("fj11t4");
    const fin = await loginAs(fx.users.finance2.email);
    const window = { from: new Date(Date.now() - 86_400_000).toISOString(), to: new Date(Date.now() + 86_400_000).toISOString() };
    const noStep = await postWith(reconPost, "/api/finance/exports/reconciliation", fin.cookie, window);
    expect(noStep.status).toBe(403);
    expect((await noStep.json()).error.code).toBe("STEP_UP_REQUIRED");
    await markSessionStepUp(fin.token);
    const res = await postWith(reconPost, "/api/finance/exports/reconciliation", fin.cookie, window);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/text\/csv/);
    const csv = await res.text();
    const header = csv.split("\n")[0]!;
    expect(header).toBe("invoice_id,stripe_invoice_id,stripe_payment_intent_id,account_id,amount_due_cents,amount_paid_cents,currency,status,period_start,period_end,created_at");
    expect(header).not.toMatch(/card|last4|brand|exp|address|email|name/i);
    expect(csv).not.toContain("NPI-CANARY-NAME");
    expect(await fx.prisma.auditEvent.count({ where: { action: "reconciliation_exported", actorId: fx.users.finance2.id } })).toBeGreaterThanOrEqual(1);
  });

  it("FJ11-T5 the search term never appears in logs or audit (HMAC only); results are minimal per role", async () => {
    const c = await customerWithHistory("fj11t5");
    const { lines, restore } = createTestLogger();
    try {
      const sup = await loginAs(fx.users.support1.email);
      const res = await postWith(searchPost, "/api/support/customers/search", sup.cookie, { email: c.email.toUpperCase() });
      const { results } = await res.json();
      expect(results).toEqual([{ accountId: c.account.id, legalName: c.account.legalName, maskedEmail: expect.stringMatching(/^f\*+@example\.test$/), entitlement: "ACTIVE" }]);
      const adm = await loginAs(fx.users.admin1.email);
      const adminRes = await (await postWith(searchPost, "/api/support/customers/search", adm.cookie, { accountId: c.account.id })).json();
      expect(Object.keys(adminRes.results[0]).sort()).toEqual(["accountId", "email", "legalName"]);
      expect((await postWith(searchPost, "/api/support/customers/search", sup.cookie, { email: c.email, accountId: c.account.id })).status).toBe(400);

      const audits = await fx.prisma.auditEvent.findMany({ where: { action: "customer_lookup", actorId: { in: [fx.users.support1.id, fx.users.admin1.id] } }, orderBy: { at: "desc" }, take: 2 });
      expect(audits[0]!.metadata).toMatchObject({ queryHmac: expect.stringMatching(/^[a-f0-9]{64}$/), resultCount: 1 });
      expect(JSON.stringify(audits)).not.toContain(c.email);
      expect(JSON.stringify(lines)).not.toContain(c.email);
      expect(JSON.stringify(lines).toLowerCase()).not.toContain(c.email.toLowerCase());
    } finally {
      restore();
    }
  });

  it("FJ11-T6 Support/Finance cancel at period end; Finance cancel-now needs step-up and asks Stripe once", async () => {
    const c = await customerWithHistory("fj11t6");
    const sup = await loginAs(fx.users.support1.email);
    const cancel = await postWith(supportCancel, `/api/support/customers/${c.account.id}/cancel`, sup.cookie, { reasonCode: "customer_request" }, { id: c.account.id });
    expect(cancel.status).toBe(202);
    expect(fake.get(c.sub.id).cancel_at_period_end).toBe(true);

    const fin = await loginAs(fx.users.finance1.email);
    const noStep = await postWith(cancelNowPost, `/api/finance/customers/${c.account.id}/cancel-now`, fin.cookie, { reasonCode: "other" }, { id: c.account.id });
    expect((await noStep.json()).error.code).toBe("STEP_UP_REQUIRED");
    await markSessionStepUp(fin.token);
    const now = await postWith(cancelNowPost, `/api/finance/customers/${c.account.id}/cancel-now`, fin.cookie, { reasonCode: "other" }, { id: c.account.id });
    expect(now.status).toBe(200);
    expect(fake.get(c.sub.id).status).toBe("canceled");
    expect(fake.calls.filter((x) => x.method === "DELETE")).toHaveLength(1);
    expect(await fx.prisma.auditEvent.count({ where: { action: "subscription_cancelled", accountId: c.account.id, actorId: fx.users.finance1.id } })).toBe(1);
  });
});
