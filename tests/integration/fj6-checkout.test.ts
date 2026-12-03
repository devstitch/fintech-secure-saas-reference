import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { GET as plansGet } from "@/app/api/plans/route";
import { POST as checkoutPost } from "@/app/api/billing/checkout-session/route";
import { resetRateLimits } from "@/server/http/rate-limit";
import { callRoute } from "../helpers/call-route";
import { ORIGIN, ensureUser, loginAs } from "../helpers/auth";
import { FakeStripe } from "../helpers/fake-stripe";
import { applyTestEnv } from "../helpers/test-env";

applyTestEnv();
const db = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL } } });
let fake: FakeStripe;
let planId: string;

async function customer(tag: string) {
  const email = `fj6-${tag}-${randomUUID().slice(0, 8)}@example.test`;
  const { user } = await ensureUser(db, { email, role: "CUSTOMER" });
  const account = await db.account.create({ data: { ownerUserId: user.id, legalName: `FJ6 ${tag}` } });
  return { user, account, session: await loginAs(email) };
}

const checkout = (cookie: string, body: unknown, nonce?: string) =>
  callRoute(checkoutPost, {
    method: "POST",
    url: "http://localhost:3000/api/billing/checkout-session",
    headers: { cookie, origin: ORIGIN, "content-type": "application/json", ...(nonce ? { "idempotency-key": nonce } : {}) },
    body: JSON.stringify(body),
  });

beforeAll(async () => {
  const code = `fj6_${Date.now()}`;
  planId = (await db.plan.create({ data: { code, name: "FJ6 Plan", amountCents: 2900, currency: "usd", interval: "month", stripePriceId: `price_${code}` } })).id;
});
afterAll(() => db.$disconnect());
beforeEach(() => {
  resetRateLimits();
  fake = new FakeStripe().install();
});
afterEach(() => FakeStripe.reset());

describe("FJ6 plans & checkout session", () => {
  it("FJ6-T0 GET /api/plans is public and shows DB prices only", async () => {
    const res = await callRoute(plansGet, { url: "http://localhost:3000/api/plans" });
    expect(res.status).toBe(200);
    const { plans } = (await res.json()) as { plans: Array<Record<string, unknown>> };
    const mine = plans.find((p) => p.id === planId)!;
    expect(mine).toMatchObject({ amountCents: 2900, currency: "usd", interval: "month", available: true });
    expect(Object.keys(mine).sort()).toEqual(["amountCents", "available", "code", "currency", "features", "id", "interval", "name"]);
    expect(JSON.stringify(plans)).not.toMatch(/price_/); // Stripe ids are not published
  });

  it("FJ6-T1 (FT-14) creates a session with the DB price; client price/amount fields → 400", async () => {
    const { account, session } = await customer("t1");
    const res = await checkout(session.cookie, { planId });
    expect(res.status).toBe(200);
    const { url } = (await res.json()) as { url: string };
    expect(url).toMatch(/^https:\/\/checkout\.stripe\.com\//);

    const call = fake.writes(/checkout\/sessions/)[0]!;
    expect(call.form["line_items[0][price]"]).toMatch(/^price_fj6_/); // from our DB
    expect(call.form.mode).toBe("subscription");
    expect(call.form.client_reference_id).toBe(account.id);
    expect(call.form.success_url).toBe("http://localhost:3000/billing/success?session_id={CHECKOUT_SESSION_ID}");
    expect(call.form.cancel_url).toBe("http://localhost:3000/pricing?checkout=cancelled");
    expect((await db.account.findUniqueOrThrow({ where: { id: account.id } })).stripeCustomerId).toMatch(/^cus_/);

    for (const tampered of [{ planId, priceId: "price_evil" }, { planId, amount: 1 }, { planId, unit_amount: 1 }, { price: "price_evil" }]) {
      const bad = await checkout(session.cookie, tampered);
      expect(bad.status, JSON.stringify(tampered)).toBe(400);
    }
    expect(fake.writes(/checkout\/sessions/)).toHaveLength(1);
    expect(await db.auditEvent.count({ where: { action: "checkout_session_created", accountId: account.id } })).toBe(1);
  });

  it("FJ6-T2 a second click with the same nonce returns the same session; customer created once", async () => {
    const { session } = await customer("t2");
    const nonce = randomUUID();
    const a = (await (await checkout(session.cookie, { planId }, nonce)).json()) as { url: string };
    const b = (await (await checkout(session.cookie, { planId }, nonce)).json()) as { url: string };
    expect(b.url).toBe(a.url);
    expect([...fake.objects.values()].filter((o) => o.object === "checkout.session")).toHaveLength(1);
    expect([...fake.objects.values()].filter((o) => o.object === "customer")).toHaveLength(1);
    const keys = fake.writes(/checkout\/sessions/).map((c) => c.idempotencyKey);
    expect(new Set(keys).size).toBe(1);
    expect(keys[0]).toMatch(new RegExp(`^checkout:[0-9a-f-]{36}:${planId}:${nonce}$`));
    expect((await checkout(session.cookie, { planId }, "not-a-uuid")).status).toBe(400);
  });

  it("FJ6-T3 account with a live subscription → 409; a cancelled one does not block", async () => {
    const { account, session } = await customer("t3");
    const sub = await db.subscription.create({
      data: { accountId: account.id, stripeSubscriptionId: `sub_fj6_${randomUUID()}`, planId, stripeStatus: "active", cancelAtPeriodEnd: false, currentPeriodEnd: new Date(), stripeUpdatedAt: new Date() },
    });
    expect((await checkout(session.cookie, { planId })).status).toBe(409);
    await db.subscription.update({ where: { id: sub.id }, data: { stripeStatus: "canceled" } });
    expect((await checkout(session.cookie, { planId })).status).toBe(200);
  });

  it("FJ6-T4 SUPPORT / FINANCE / ADMIN calling checkout → 403 (and nothing sent to Stripe)", async () => {
    for (const role of ["SUPPORT", "FINANCE", "ADMIN"] as const) {
      const email = `fj6-${role.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`;
      await ensureUser(db, { email, role });
      const { cookie } = await loginAs(email);
      expect((await checkout(cookie, { planId })).status, role).toBe(403);
    }
    expect(fake.calls).toHaveLength(0);
  });

  it("FJ6-T5 metadata sent to Stripe contains internal IDs only", async () => {
    const { account, session } = await customer("t5");
    await checkout(session.cookie, { planId });
    const customerCall = fake.writes(/\/v1\/customers$/)[0]!;
    const sessionCall = fake.writes(/checkout\/sessions/)[0]!;
    const metaKeys = (form: Record<string, string>) => Object.keys(form).filter((k) => /metadata\]?\[/.test(k) || k.startsWith("metadata["));
    expect(metaKeys(customerCall.form)).toEqual(["metadata[accountId]"]);
    expect(metaKeys(sessionCall.form).sort()).toEqual(
      ["metadata[accountId]", "metadata[planId]", "subscription_data[metadata][accountId]", "subscription_data[metadata][planId]"].sort(),
    );
    for (const k of metaKeys(sessionCall.form)) expect(sessionCall.form[k]).toMatch(/^[0-9a-f-]{36}$/);
    expect(customerCall.form["metadata[accountId]"]).toBe(account.id);
    expect(customerCall.idempotencyKey).toBe(`customer:${account.id}`);
  });

  it("FJ6-T6 (FT-01 server part) request and response bodies contain no card fields", async () => {
    const { session } = await customer("t6");
    const res = await checkout(session.cookie, { planId });
    const body = await res.text();
    const sent = JSON.stringify(fake.calls.map((c) => c.form));
    for (const text of [body, sent]) {
      expect(text).not.toMatch(/card|cvc|cvv|exp_month|number/i);
      expect(text).not.toMatch(/\b\d{13,19}\b/);
    }
    // An attempt to post card fields to our API is rejected by the strict schema.
    expect((await checkout(session.cookie, { planId, card: { number: "x" } })).status).toBe(400);
  });

  it("FJ6-T7 unsynced or unknown plan → 409 / 404; customer without an account → 404", async () => {
    const { session } = await customer("t7");
    const unsynced = await db.plan.create({ data: { code: `fj6u_${Date.now()}`, name: "Unsynced", amountCents: 100, currency: "usd", interval: "month" } });
    expect((await checkout(session.cookie, { planId: unsynced.id })).status).toBe(409);
    expect((await checkout(session.cookie, { planId: randomUUID() })).status).toBe(404);
    const email = `fj6-noacct-${randomUUID().slice(0, 8)}@example.test`;
    await ensureUser(db, { email, role: "CUSTOMER" });
    expect((await checkout((await loginAs(email)).cookie, { planId })).status).toBe(404);
  });
});
