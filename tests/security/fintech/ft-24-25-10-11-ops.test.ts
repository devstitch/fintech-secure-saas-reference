import { execFileSync } from "node:child_process";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as checkoutPost } from "@/app/api/billing/checkout-session/route";
import { POST as cancelPost } from "@/app/api/billing/cancel/route";
import { POST as portalPost } from "@/app/api/billing/portal-session/route";
import { GET as supportView } from "@/app/api/support/customers/[id]/route";
import { POST as refundRequestPost } from "@/app/api/support/customers/[id]/refund-requests/route";
import { POST as approvePost } from "@/app/api/finance/refund-requests/[id]/approve/route";
import { GET as auditGet } from "@/app/api/admin/audit/route";
import { GET as webhooksGet } from "@/app/api/admin/webhooks/route";
import { POST as replayPost } from "@/app/api/admin/webhooks/[id]/replay/route";
import { POST as recoverPost } from "@/app/api/admin/webhooks/recover/route";
import { AUDIT_METADATA_KEYS } from "@/server/audit/metadata";
import { runReconciliation } from "@/server/jobs/reconciliation";
import { MAX_ATTEMPTS, processOnce } from "@/server/webhooks/processor";
import { callRoute } from "../../helpers/call-route";
import { markSessionStepUp } from "../../helpers/auth";
import { FakeStripe } from "../../helpers/fake-stripe";
import { linkedCustomer } from "../../helpers/billing-fixtures";
import { postSignedEvent, stripeEvent } from "../../helpers/webhooks";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** FJ13 — audit, webhook history, recovery & replay, reconciliation (FT-24, FT-25, FT-10, FT-11). */
const fx = setupSecurityFixtures();
let fake: FakeStripe;
beforeEach(() => {
  fake = new FakeStripe().install();
});
afterEach(() => FakeStripe.reset());

const req = (handler: typeof checkoutPost, method: string, url: string, cookie: string, opts: { params?: Record<string, string>; body?: unknown } = {}) =>
  callRoute(handler, {
    method,
    url: `http://localhost:3000${url}`,
    headers: { cookie, ...(method === "GET" ? {} : { origin: ORIGIN, "content-type": "application/json" }) },
    params: opts.params,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
async function stepUp(email: string) {
  const s = await loginAs(email);
  await markSessionStepUp(s.token);
  return s;
}

describe("FT-24 / FT-25 / FT-10 / FT-11 operations", () => {
  it("FT-24 FJ13-T1 a scripted flow produces exactly the expected audit rows, allowlisted metadata only", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj13t1", { amountCents: 30_000 });
    await fx.prisma.account.update({ where: { id: c.account.id }, data: { billingAddress: { line1: "NPI-CANARY-NAME Road" } } });
    const cu = await loginAs(c.email, c.password);
    expect((await req(checkoutPost, "POST", "/api/billing/checkout-session", cu.cookie, { body: { planId: c.plan.id } })).status).toBe(200);
    const pi = fake.put({ id: fake.id("pi"), object: "payment_intent", status: "succeeded" });
    const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
    const inv = fake.invoice({ customer: c.customerId, amount_paid: 30_000, payments: { object: "list", data: [{ payment: { payment_intent: pi.id } }] }, parent: { subscription_details: { subscription: sub.id } } });
    await postSignedEvent(stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" }));
    await postSignedEvent(stripeEvent("invoice.paid", { id: inv.id, object: "invoice" }));
    await processOnce({ maxEvents: 20 });
    const sup = await loginAs(fx.users.support1.email);
    expect((await req(supportView, "GET", `/api/support/customers/${c.account.id}`, sup.cookie, { params: { id: c.account.id } })).status).toBe(200);
    const invoice = await fx.prisma.invoice.findUniqueOrThrow({ where: { stripeInvoiceId: inv.id } });
    const rr = await (await req(refundRequestPost, "POST", `/api/support/customers/${c.account.id}/refund-requests`, sup.cookie, { params: { id: c.account.id }, body: { invoiceId: invoice.id, amountCents: 25_000, reasonCode: "service_issue", note: "NPI-CANARY-NAME" } })).json();
    const fin2 = await stepUp(fx.users.finance2.email);
    expect((await req(approvePost, "POST", `/api/finance/refund-requests/${rr.id}/approve`, fin2.cookie, { params: { id: rr.id } })).status).toBe(200);
    expect((await req(cancelPost, "POST", "/api/billing/cancel", cu.cookie, { body: { reasonCode: "too_expensive" } })).status).toBe(202);
    expect((await req(portalPost, "POST", "/api/billing/portal-session", cu.cookie)).status).toBe(200);

    const rows = await fx.prisma.auditEvent.findMany({ where: { accountId: c.account.id }, orderBy: [{ at: "asc" }, { id: "asc" }] });
    expect(rows.map((r) => r.action)).toEqual([
      "checkout_session_created",
      "subscription_created",
      "entitlement_changed",
      "payment_succeeded",
      "financial_details_viewed",
      "refund_requested",
      "refund_approved",
      "refund_created",
      "subscription_cancel_requested",
      "billing_portal_opened",
    ]);
    for (const r of rows) {
      expect(r.at, r.action).toBeInstanceOf(Date);
      expect(["user", "system", "stripe_webhook", "job"]).toContain(r.actorType);
      expect(["success", "failure", "denied"]).toContain(r.result);
      for (const key of Object.keys(r.metadata as object)) expect(AUDIT_METADATA_KEYS as readonly string[], `${r.action}.${key}`).toContain(key);
      const text = JSON.stringify(r.metadata);
      expect(text, r.action).not.toMatch(/NPI-CANARY|\b\d{13,19}\b|@example\.test/);
    }
    expect(rows.find((r) => r.action === "refund_created")!.actorId).toBe(fx.users.finance2.id);
    expect(rows.find((r) => r.action === "subscription_created")!.actorType).toBe("stripe_webhook");
  });

  it("FT-25 FJ13-T2 tampering with an audit row makes `npm run audit:verify` fail; sf_app cannot UPDATE", async () => {
    const root = path.resolve(__dirname, "../../..");
    const target = await fx.prisma.auditEvent.findFirstOrThrow({ orderBy: { at: "desc" } });
    const setResult = (value: string) =>
      fx.prisma.$transaction([
        fx.prisma.$executeRawUnsafe(`ALTER TABLE "AuditEvent" DISABLE TRIGGER audit_event_no_update_delete`),
        fx.prisma.$executeRaw`UPDATE "AuditEvent" SET "result" = ${value} WHERE "id" = ${target.id}`,
        fx.prisma.$executeRawUnsafe(`ALTER TABLE "AuditEvent" ENABLE TRIGGER audit_event_no_update_delete`),
      ]);
    const verify = () => {
      try {
        execFileSync(process.execPath, [require.resolve("tsx/cli"), "--conditions=react-server", "scripts/audit-verify.ts"], {
          cwd: root, env: { ...process.env }, encoding: "utf8", stdio: "pipe",
        });
        return { code: 0, out: "" };
      } catch (e) {
        const err = e as { status?: number; stderr?: string };
        return { code: err.status ?? 1, out: err.stderr ?? "" };
      }
    };
    await setResult(target.result === "success" ? "failure" : "success");
    try {
      const broken = verify();
      expect(broken.code).toBe(1);
      expect(broken.out).toContain(target.id);
    } finally {
      await setResult(target.result);
    }
    expect(verify().code).toBe(0);
  }, 120_000);

  it("FT-10 FJ13-T3 replaying a DEAD event processes it once; a second replay is refused; ADMIN + step-up only", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj13t3");
    const subId = fake.id("sub");
    const event = stripeEvent("customer.subscription.created", { id: subId, object: "subscription" });
    await postSignedEvent(event);
    let clock = new Date();
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await processOnce({ now: () => clock });
      clock = new Date(clock.getTime() + 25 * 3_600_000);
    }
    const dead = await fx.prisma.webhookEvent.findUniqueOrThrow({ where: { stripeEventId: event.id } });
    expect(dead.status).toBe("DEAD");
    const created = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" }); // the bug is fixed / object exists now
    fake.objects.delete(created.id);
    fake.put({ ...created, id: subId });

    const fin = await stepUp(fx.users.finance1.email);
    expect((await req(replayPost, "POST", `/api/admin/webhooks/${dead.id}/replay`, fin.cookie, { params: { id: dead.id }, body: { reason: "Stripe object fixed, replay" } })).status).toBe(403);
    const admNoStep = await loginAs(fx.users.admin1.email);
    expect((await (await req(replayPost, "POST", `/api/admin/webhooks/${dead.id}/replay`, admNoStep.cookie, { params: { id: dead.id }, body: { reason: "Stripe object fixed, replay" } })).json()).error.code).toBe("STEP_UP_REQUIRED");
    const adm = await stepUp(fx.users.admin1.email);
    expect((await req(replayPost, "POST", `/api/admin/webhooks/${dead.id}/replay`, adm.cookie, { params: { id: dead.id }, body: { reason: "short" } })).status).toBe(400);
    expect((await req(replayPost, "POST", `/api/admin/webhooks/${dead.id}/replay`, adm.cookie, { params: { id: dead.id }, body: { reason: "Stripe object fixed, replay" } })).status).toBe(202);
    await processOnce({ maxEvents: 20 });
    expect((await fx.prisma.webhookEvent.findUniqueOrThrow({ where: { id: dead.id } })).status).toBe("PROCESSED");
    expect((await req(replayPost, "POST", `/api/admin/webhooks/${dead.id}/replay`, adm.cookie, { params: { id: dead.id }, body: { reason: "Stripe object fixed, replay" } })).status).toBe(409);
    expect(await fx.prisma.auditEvent.count({ where: { action: "webhook_replayed", resourceId: dead.id } })).toBe(1);
    expect(await fx.prisma.auditEvent.count({ where: { action: "subscription_created", accountId: c.account.id } })).toBe(1);
  }, 120_000);

  it("FT-11 FJ13-T4 recovery inserts only missing events and each is processed once", async () => {
    const c = await linkedCustomer(fx.prisma, fake, "fj13t4");
    const now = Math.floor(Date.now() / 1000);
    const subs = [0, 1, 2].map(() => fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" }));
    const events = subs.map((s, i) => fake.put({ ...stripeEvent("customer.subscription.created", { id: s.id, object: "subscription" }, { created: now - 60 - i }), delivered: false }));
    await postSignedEvent(events[0]); // this one did arrive before the outage
    const adm = await stepUp(fx.users.admin1.email);
    const window = { from: new Date((now - 3600) * 1000).toISOString(), to: new Date((now + 60) * 1000).toISOString() };
    const first = await (await req(recoverPost, "POST", "/api/admin/webhooks/recover", adm.cookie, { body: window })).json();
    expect(first).toEqual({ found: 3, inserted: 2 });
    await processOnce({ maxEvents: 20 });
    const second = await (await req(recoverPost, "POST", "/api/admin/webhooks/recover", adm.cookie, { body: window })).json();
    expect(second).toEqual({ found: 3, inserted: 0 });
    await processOnce({ maxEvents: 20 });
    const listCall = fake.calls.find((x) => x.method === "GET" && x.path === "/v1/events")!;
    expect(listCall.query.delivery_success).toEqual(["false"]);
    for (const e of events) expect((await fx.prisma.webhookEvent.findUniqueOrThrow({ where: { stripeEventId: e.id } })).status).toBe("PROCESSED");
    expect(await fx.prisma.auditEvent.count({ where: { action: "subscription_created", accountId: c.account.id } })).toBe(3);
    expect(await fx.prisma.auditEvent.count({ where: { action: "webhook_recovery_run", actorId: fx.users.admin1.id } })).toBeGreaterThanOrEqual(2);
  });

  it("FJ13-T5 reconciliation detects an injected mismatch and records it (never auto-fixes)", async () => {
    const ok = await linkedCustomer(fx.prisma, fake, "fj13ok");
    const bad = await linkedCustomer(fx.prisma, fake, "fj13bad");
    for (const c of [ok, bad]) {
      const sub = fake.subscription({ customer: c.customerId, price: c.priceId, status: "active" });
      await postSignedEvent(stripeEvent("customer.subscription.created", { id: sub.id, object: "subscription" }));
    }
    await processOnce({ maxEvents: 20 });
    const badSub = await fx.prisma.subscription.findFirstOrThrow({ where: { accountId: bad.account.id } });
    fake.get(badSub.stripeSubscriptionId).status = "canceled"; // Stripe changed later; that webhook never arrived
    const runAt = new Date();
    await runReconciliation(runAt);
    const rows = await fx.prisma.reconciliationMismatch.findMany({ where: { runAt, accountId: { in: [ok.account.id, bad.account.id] } } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accountId: bad.account.id, expected: "CANCELLED", actual: "ACTIVE", stripeSubscriptionId: badSub.stripeSubscriptionId });
    expect((await fx.prisma.account.findUniqueOrThrow({ where: { id: bad.account.id } })).entitlement).toBe("ACTIVE"); // not fixed silently
  });

  it("FJ13-T6 Finance sees financial webhook types and audit actions only; Admin sees all; Support 403", async () => {
    await postSignedEvent(stripeEvent("customer.updated", { id: "cus_fj13t6", object: "customer" }));
    await postSignedEvent(stripeEvent("invoice.paid", { id: "in_fj13t6", object: "invoice" }));
    const fin = await loginAs(fx.users.finance1.email);
    const adm = await loginAs(fx.users.admin1.email);
    const sup = await loginAs(fx.users.support1.email);
    const finHooks = (await (await req(webhooksGet, "GET", "/api/admin/webhooks?size=100", fin.cookie)).json()).events as Array<{ type: string }>;
    expect(finHooks.length).toBeGreaterThan(0);
    expect(finHooks.every((e) => /^(checkout\.session|customer\.subscription|invoice|charge|refund|payment_intent)\./.test(e.type))).toBe(true);
    const admHooks = (await (await req(webhooksGet, "GET", "/api/admin/webhooks?type=customer.updated", adm.cookie)).json()).events;
    expect(admHooks.length).toBeGreaterThan(0);
    expect((await req(webhooksGet, "GET", "/api/admin/webhooks", sup.cookie)).status).toBe(403);

    const finAudit = (await (await req(auditGet, "GET", "/api/admin/audit?size=100", fin.cookie)).json()).events as Array<{ action: string }>;
    expect(finAudit.some((e) => e.action === "login_success" || e.action === "role_changed")).toBe(false);
    const admAudit = (await (await req(auditGet, "GET", "/api/admin/audit?action=login_success&size=5", adm.cookie)).json()).events as Array<Record<string, unknown>>;
    expect(admAudit.length).toBeGreaterThan(0);
    expect(Object.keys(admAudit[0]!)).not.toContain("ip");
    expect((await req(auditGet, "GET", "/api/admin/audit", sup.cookie)).status).toBe(403);
  });
});
