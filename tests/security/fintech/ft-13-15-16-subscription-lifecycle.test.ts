import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as checkoutPost } from "@/app/api/billing/checkout-session/route";
import { POST as cancelPost } from "@/app/api/billing/cancel/route";
import { POST as reactivatePost } from "@/app/api/billing/reactivate/route";
import { hasPaidAccess } from "@/server/billing/entitlements";
import { runGraceJob } from "@/server/jobs/grace";
import { clearSentMailForTests, drainOutbox, sentMailForTests } from "@/server/notifications/outbox";
import { processOnce } from "@/server/webhooks/processor";
import { callRoute } from "../../helpers/call-route";
import { FakeStripe } from "../../helpers/fake-stripe";
import { linkedCustomer } from "../../helpers/billing-fixtures";
import { postSignedEvent, stripeEvent } from "../../helpers/webhooks";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** FJ9 — lifecycle, entitlements, failed payments (docs/fintech/05). */
const fx = setupSecurityFixtures();
let fake: FakeStripe;
beforeEach(() => {
  fake = new FakeStripe().install();
  clearSentMailForTests();
});
afterEach(() => FakeStripe.reset());

const account = (id: string) => fx.prisma.account.findUniqueOrThrow({ where: { id } });
async function deliver(type: string, objectId: string, objectType: string) {
  await postSignedEvent(stripeEvent(type, { id: objectId, object: objectType }));
  await processOnce({ maxEvents: 50 });
}
const post = (handler: typeof cancelPost, url: string, cookie: string, body?: unknown) =>
  callRoute(handler, {
    method: "POST",
    url: `http://localhost:3000${url}`,
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

describe("FT-13 / FT-15 / FT-16 subscription lifecycle", () => {
  it("FT-13 FJ9-T2 the success redirect changes nothing; only the processed webhook activates", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj9t2");
    const { cookie } = await loginAs(c.email, c.password);
    const res = await post(checkoutPost, "/api/billing/checkout-session", cookie, { planId: c.plan.id });
    expect(res.status).toBe(200);
    const sessionId = fake.writes(/checkout\/sessions/)[0] ? [...fake.objects.values()].find((o) => o.object === "checkout.session")!.id : "";
    // The customer "comes back" from Checkout: nothing in our API takes session_id, so nothing changes.
    expect((await account(c.account.id)).entitlement).toBe("NONE");
    const apiFiles: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else apiFiles.push(fs.readFileSync(full, "utf8"));
      }
    };
    walk(path.resolve(__dirname, "../../../src/app/api"));
    expect(apiFiles.join("\n")).not.toMatch(/session_id|searchParams\.get\(\s*["']success/);

    // Checkout completes but payment is not confirmed yet → PENDING_ACTIVATION, not ACTIVE.
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "incomplete" });
    Object.assign(fake.get(sessionId), { status: "complete", subscription: sub.id });
    await deliver("checkout.session.completed", sessionId, "checkout.session");
    expect((await account(c.account.id)).entitlement).toBe("PENDING_ACTIVATION");
    expect(await fx.prisma.auditEvent.count({ where: { action: "checkout_completed", accountId: c.account.id } })).toBe(1);

    // Payment confirmed → verified webhook → ACTIVE.
    sub.status = "active";
    await deliver("customer.subscription.updated", sub.id, "subscription");
    expect((await account(c.account.id)).entitlement).toBe("ACTIVE");
  });

  it("FT-13 FJ9-T2b a session that names another account (customer mismatch) never grants it access", async () => {
    const victim = await linkedCustomer(fx.prisma, fake, "fj9victim");
    const attacker = await linkedCustomer(fx.prisma, fake, "fj9attacker");
    const sub = fake.subscription({ customer: attacker.customerId, price: attacker.priceId, status: "active" });
    const session = fake.put({ id: fake.id("cs_test"), object: "checkout.session", client_reference_id: victim.account.id, customer: attacker.customerId, subscription: sub.id, status: "complete" });
    await deliver("checkout.session.completed", session.id, "checkout.session");
    expect((await account(victim.account.id)).entitlement).toBe("NONE");
    expect((await fx.prisma.webhookEvent.findFirstOrThrow({ where: { objectId: session.id } })).lastError).toBe("RetryableWebhookError:customer_mismatch");
  });

  it("FT-15 FJ9-T3 payment failed → GRACE + one email; after grace → SUSPENDED; invoice.paid → ACTIVE", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj9t3");
    const pm = fake.put({ id: fake.id("pm"), object: "payment_method", type: "card", card: { brand: "visa", last4: "0341", exp_month: 4, exp_year: 2031 } });
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active", default_payment_method: pm.id });
    await deliver("customer.subscription.created", sub.id, "subscription");
    expect((await account(c.account.id)).entitlement).toBe("ACTIVE");

    const pi = fake.put({ id: fake.id("pi"), object: "payment_intent", status: "requires_payment_method", last_payment_error: { code: "card_declined" } });
    const inv = fake.invoice({ customer: c.customerId, status: "open", amount_paid: 0, payments: { object: "list", data: [{ payment: { payment_intent: pi.id } }] }, parent: { subscription_details: { subscription: sub.id } } });
    sub.status = "past_due";
    const failed = stripeEvent("invoice.payment_failed", { id: inv.id, object: "invoice" });
    await postSignedEvent(failed);
    await postSignedEvent(stripeEvent("invoice.payment_failed", { id: inv.id, object: "invoice" })); // Stripe retry → second event
    await processOnce({ maxEvents: 50 });
    await drainOutbox();
    let a = await account(c.account.id);
    expect(a.entitlement).toBe("GRACE");
    expect(a.graceUntil).not.toBeNull();
    expect((await fx.prisma.invoice.findUniqueOrThrow({ where: { stripeInvoiceId: inv.id } })).failureCode).toBe("card_declined");
    expect(sentMailForTests().filter((m) => m.to === c.email && m.template === "payment_failed")).toHaveLength(1);
    expect(await fx.prisma.auditEvent.count({ where: { action: "payment_failed", accountId: c.account.id } })).toBe(1);

    const afterGrace = new Date(a.graceUntil!.getTime() + 1000);
    expect((await runGraceJob(afterGrace)).suspended).toBeGreaterThanOrEqual(1);
    a = await account(c.account.id);
    expect(a.entitlement).toBe("SUSPENDED");
    expect(hasPaidAccess(a)).toBe(false);

    sub.status = "active";
    Object.assign(inv, { status: "paid", amount_paid: 1900 });
    await deliver("invoice.paid", inv.id, "invoice");
    a = await account(c.account.id);
    expect(a.entitlement).toBe("ACTIVE");
    expect(a.graceUntil).toBeNull();
    expect(await fx.prisma.auditEvent.count({ where: { action: "payment_succeeded", accountId: c.account.id } })).toBe(1);
    const card = await fx.prisma.paymentMethodDisplay.findUniqueOrThrow({ where: { accountId: c.account.id } });
    expect(card).toMatchObject({ brand: "visa", last4: "0341", expMonth: 4, expYear: 2031 });
  });

  it("FT-15 FJ9-T3b the grace job re-checks Stripe: a recovered subscription is NOT suspended", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj9t3b");
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "past_due" });
    await deliver("customer.subscription.updated", sub.id, "subscription");
    const a = await account(c.account.id);
    expect(a.entitlement).toBe("GRACE");
    sub.status = "active"; // paid in the meantime, webhook not here yet
    await runGraceJob(new Date(a.graceUntil!.getTime() + 1000));
    expect((await account(c.account.id)).entitlement).toBe("ACTIVE");
  });

  it("FT-16 FJ9-T4 cancel at period end → CANCELS_AT_PERIOD_END; reactivate → ACTIVE; period end → CANCELLED", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj9t4");
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
    await deliver("customer.subscription.created", sub.id, "subscription");
    const { cookie } = await loginAs(c.email, c.password);

    const cancel = await post(cancelPost, "/api/billing/cancel", cookie, { reasonCode: "too_expensive", note: "NPI-CANARY-NAME" });
    expect(cancel.status).toBe(202);
    expect(fake.get(sub.id).cancel_at_period_end).toBe(true);
    expect((await account(c.account.id)).entitlement).toBe("ACTIVE"); // not until the webhook says so
    const req = await fx.prisma.auditEvent.findFirstOrThrow({ where: { action: "subscription_cancel_requested", accountId: c.account.id } });
    expect(req.metadata).toMatchObject({ reasonCode: "too_expensive" });
    expect(JSON.stringify(req)).not.toContain("NPI-CANARY-NAME");
    expect(fake.writes(/subscriptions\//)[0]!.idempotencyKey).toMatch(/^cancel:sub_/);

    await deliver("customer.subscription.updated", sub.id, "subscription");
    expect((await account(c.account.id)).entitlement).toBe("CANCELS_AT_PERIOD_END");
    expect(hasPaidAccess(await account(c.account.id))).toBe(true);

    expect((await post(reactivatePost, "/api/billing/reactivate", cookie)).status).toBe(202);
    await deliver("customer.subscription.updated", sub.id, "subscription");
    expect((await account(c.account.id)).entitlement).toBe("ACTIVE");
    expect(await fx.prisma.auditEvent.count({ where: { action: "subscription_reactivated", accountId: c.account.id } })).toBe(1);

    // Period ends: Stripe deletes the subscription.
    sub.status = "canceled";
    await deliver("customer.subscription.deleted", sub.id, "subscription");
    const a = await account(c.account.id);
    expect(a.entitlement).toBe("CANCELLED");
    expect(hasPaidAccess(a)).toBe(false);
    expect(await fx.prisma.auditEvent.count({ where: { action: "subscription_cancelled", accountId: c.account.id } })).toBe(1);
    expect((await post(cancelPost, "/api/billing/cancel", cookie, { reasonCode: "other" })).status).toBe(409);
  });

  it("FJ9-T6 charge.dispute.created → Dispute row for Finance, audited once", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj9t6");
    const charge = fake.put({ id: fake.id("ch"), object: "charge", customer: c.customerId, payment_intent: null });
    const dispute = fake.put({ id: fake.id("dp"), object: "dispute", charge: charge.id, amount: 1900, currency: "usd", status: "needs_response", reason: "fraudulent" });
    await deliver("charge.dispute.created", dispute.id, "dispute");
    await deliver("charge.dispute.created", dispute.id, "dispute");
    const row = await fx.prisma.dispute.findUniqueOrThrow({ where: { stripeDisputeId: dispute.id } });
    expect(row).toMatchObject({ accountId: c.account.id, amountCents: 1900, status: "needs_response", reason: "fraudulent" });
    expect(await fx.prisma.auditEvent.count({ where: { action: "dispute_opened", accountId: c.account.id } })).toBe(1);
  });
});
