import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyStripeSubscription } from "@/server/billing/apply-subscription";
import { clearSentMailForTests, drainOutbox, sentMailForTests } from "@/server/notifications/outbox";
import { MAX_ATTEMPTS, processOnce, sanitiseError } from "@/server/webhooks/processor";
import { FakeStripe } from "../../helpers/fake-stripe";
import { linkedCustomer } from "../../helpers/billing-fixtures";
import { postSignedEvent, stripeEvent } from "../../helpers/webhooks";
import { setupSecurityFixtures } from "../helpers/fixtures";

/** FJ8 — webhook processor: idempotency, ordering, retries, outbox (docs/fintech/06 W5–W10). */
const fx = setupSecurityFixtures();
let fake: FakeStripe;

beforeEach(() => {
  fake = new FakeStripe().install();
  clearSentMailForTests();
});
afterEach(() => FakeStripe.reset());

const audits = (accountId: string, action: string) => fx.prisma.auditEvent.count({ where: { accountId, action } });
const inbox = (stripeEventId: string) => fx.prisma.webhookEvent.findUniqueOrThrow({ where: { stripeEventId } });

/** Drain the inbox until nothing is due (the processor claims due events only). */
const drain = () => processOnce({ maxEvents: 500 });

describe("FT-06..FT-10 webhook processor", () => {
  it("FT-06 FJ8-T1 the same event processed twice → one state change, one audit, one email", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj8t1");
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
    const event = stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" });
    await postSignedEvent(event);
    await postSignedEvent(event); // duplicate delivery
    await drain();
    // Force a second run of the SAME event (e.g. an admin replay or a lost acknowledgement).
    await fx.prisma.webhookEvent.update({ where: { stripeEventId: event.id }, data: { status: "RECEIVED" } });
    await drain();
    await drainOutbox();

    expect((await fx.prisma.account.findUniqueOrThrow({ where: { id: c.account.id } })).entitlement).toBe("ACTIVE");
    expect(await fx.prisma.subscription.count({ where: { stripeSubscriptionId: sub.id } })).toBe(1);
    expect(await audits(c.account.id, "subscription_created")).toBe(1);
    expect(await audits(c.account.id, "entitlement_changed")).toBe(1);
    expect(sentMailForTests().filter((m) => m.to === c.email)).toHaveLength(1);
    expect((await inbox(event.id)).status).toBe("PROCESSED");
  });

  it("FT-07 FJ8-T2 two different events for the same object change → effects happen once", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj8t2");
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
    await postSignedEvent(stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" }));
    await postSignedEvent(stripeEvent("customer.subscription.updated", { id: sub.id, object: "subscription" }));
    await drain();
    await drainOutbox();
    expect(await audits(c.account.id, "entitlement_changed")).toBe(1);
    expect(await fx.prisma.outboxEffect.count({ where: { effect: { contains: c.account.id } } })).toBe(1);
    expect(sentMailForTests().filter((m) => m.to === c.email)).toHaveLength(1);
  });

  it("FT-08 FJ8-T3 an older subscription.updated after a newer one → final state = Stripe's current object", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj8t3");
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
    const older = stripeEvent("customer.subscription.updated", { id: sub.id, object: "subscription", status: "active", cancel_at_period_end: false }, { created: 1_000 });
    const newer = stripeEvent("customer.subscription.updated", { id: sub.id, object: "subscription", status: "active", cancel_at_period_end: true }, { created: 2_000 });
    sub.cancel_at_period_end = true; // what Stripe says NOW
    await postSignedEvent(newer);
    await drain();
    await postSignedEvent(older); // arrives late with a stale snapshot
    await drain();
    const account = await fx.prisma.account.findUniqueOrThrow({ where: { id: c.account.id } });
    expect(account.entitlement).toBe("CANCELS_AT_PERIOD_END");
    expect((await fx.prisma.subscription.findUniqueOrThrow({ where: { stripeSubscriptionId: sub.id } })).cancelAtPeriodEnd).toBe(true);

    // Two workers racing: a snapshot FETCHED earlier than the stored one is ignored.
    const newerRow = await inbox(newer.id);
    const stale = { ...sub, cancel_at_period_end: false } as never;
    const result = await fx.prisma.$transaction((tx) =>
      applyStripeSubscription(tx, stale, new Date(Date.now() - 60 * 60_000), { inboxEventId: newerRow.id, stripeEventId: "evt_stale", now: new Date() }),
    );
    expect(result.changed).toBe(false);
    expect((await fx.prisma.account.findUniqueOrThrow({ where: { id: c.account.id } })).entitlement).toBe("CANCELS_AT_PERIOD_END");
  });

  it("FT-09 FJ8-T4 a temporary failure → RETRY with backoff; processed later; nothing duplicated", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj8t4");
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
    const event = stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" });
    await postSignedEvent(event);
    // Outage during processing (the test client has SDK network retries off, so one failure = one attempt).
    fake.failNext(/GET \/v1\/subscriptions\//, "network");
    const t0 = new Date();
    const first = await processOnce({ now: () => t0 });
    expect(first.retried).toBeGreaterThanOrEqual(1);
    let row = await inbox(event.id);
    expect(row.status).toBe("RETRY");
    expect(row.attempts).toBe(1);
    expect(row.nextAttemptAt!.getTime()).toBe(t0.getTime() + 60_000); // 1 minute backoff
    expect(row.lastError).toMatch(/^Stripe\w*Error/);

    expect((await processOnce({ now: () => t0 })).processed).toBe(0); // not due yet
    const later = new Date(t0.getTime() + 61_000);
    await processOnce({ now: () => later });
    row = await inbox(event.id);
    expect(row.status).toBe("PROCESSED");
    expect(await audits(c.account.id, "subscription_created")).toBe(1);
    expect((await fx.prisma.account.findUniqueOrThrow({ where: { id: c.account.id } })).entitlement).toBe("ACTIVE");
  });

  it("FT-10 FJ8-T5 a handler that always fails → DEAD after 8 attempts with a sanitised error; audited", async () => {
    const event = stripeEvent("customer.subscription.updated", { id: "sub_does_not_exist", object: "subscription" });
    await postSignedEvent(event);
    let clock = new Date();
    for (let i = 0; i < MAX_ATTEMPTS + 2; i++) {
      await processOnce({ now: () => clock });
      clock = new Date(clock.getTime() + 25 * 3_600_000);
    }
    const row = await inbox(event.id);
    expect(row.status).toBe("DEAD");
    expect(row.attempts).toBe(MAX_ATTEMPTS);
    expect(row.lastError).toBe("StripeInvalidRequestError:resource_missing");
    expect(row.lastError).not.toMatch(/sub_does_not_exist|No such/);
    expect(await fx.prisma.auditEvent.count({ where: { action: "webhook_dead_lettered", resourceId: row.id } })).toBe(1);
  });

  it("FJ8-T6 two workers in parallel never process the same row", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj8t6");
    const ids: string[] = [];
    for (let i = 0; i < 12; i++) {
      const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
      const e = stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" });
      ids.push(e.id);
      await postSignedEvent(e);
    }
    const [a, b] = await Promise.all([drain(), drain()]);
    expect(a.processed + b.processed).toBeGreaterThanOrEqual(12);
    const rows = await fx.prisma.webhookEvent.findMany({ where: { stripeEventId: { in: ids } } });
    expect(rows.every((r) => r.status === "PROCESSED" && r.attempts === 1)).toBe(true);
    expect(await audits(c.account.id, "subscription_created")).toBe(12);
  });

  it("FJ8-T7 sanitiseError keeps class + safe code only", () => {
    const e = Object.assign(new Error("No such customer: cus_secret / user@example.test"), { name: "StripeInvalidRequestError", code: "resource_missing" });
    expect(sanitiseError(e)).toBe("StripeInvalidRequestError:resource_missing");
    expect(sanitiseError(Object.assign(new Error("x"), { code: "a b; DROP" }))).toBe("Error");
    expect(sanitiseError("nope")).toBe("UnknownError");
  });
});
