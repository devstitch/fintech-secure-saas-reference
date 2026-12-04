import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as requestPost } from "@/app/api/support/customers/[id]/refund-requests/route";
import { POST as approvePost } from "@/app/api/finance/refund-requests/[id]/approve/route";
import { POST as rejectPost } from "@/app/api/finance/refund-requests/[id]/reject/route";
import { GET as queueGet } from "@/app/api/finance/refund-requests/route";
import { clearSentMailForTests, drainOutbox, sentMailForTests } from "@/server/notifications/outbox";
import { processOnce } from "@/server/webhooks/processor";
import { callRoute } from "../../helpers/call-route";
import { ensureUser, markSessionStepUp } from "../../helpers/auth";
import { FakeStripe } from "../../helpers/fake-stripe";
import { linkedCustomer } from "../../helpers/billing-fixtures";
import { postSignedEvent, stripeEvent } from "../../helpers/webhooks";
import { ORIGIN, loginAs, setupSecurityFixtures } from "../helpers/fixtures";

/** FJ12 — refunds with separation of duties (FT-19, FT-20; P9, P11, ADR-004). */
const fx = setupSecurityFixtures();
let fake: FakeStripe;
beforeEach(() => {
  fake = new FakeStripe().install();
  clearSentMailForTests();
});
afterEach(() => FakeStripe.reset());

/** A customer with one PAID invoice (amountPaid) recorded through the real webhook path. */
async function paidInvoice(tag: string, amountPaid = 50_000) {
  const c = await linkedCustomer(fx.prisma, fake, tag, { amountCents: amountPaid });
  const pi = fake.put({ id: fake.id("pi"), object: "payment_intent", status: "succeeded" });
  const inv = fake.invoice({ customer: c.customerId, amount_due: amountPaid, amount_paid: amountPaid, payments: { object: "list", data: [{ payment: { payment_intent: pi.id } }] } });
  await postSignedEvent(stripeEvent("invoice.paid", { id: inv.id, object: "invoice" }));
  await processOnce({ maxEvents: 20 });
  const invoice = await fx.prisma.invoice.findUniqueOrThrow({ where: { stripeInvoiceId: inv.id } });
  return { ...c, invoice, pi };
}

const post = (handler: typeof approvePost, url: string, cookie: string, params: Record<string, string>, body?: unknown) =>
  callRoute(handler, {
    method: "POST",
    url: `http://localhost:3000${url}`,
    headers: { cookie, origin: ORIGIN, "content-type": "application/json" },
    params,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function request(cookie: string, accountId: string, invoiceId: string, amountCents: number, extra: Record<string, unknown> = {}) {
  return post(requestPost, `/api/support/customers/${accountId}/refund-requests`, cookie, { id: accountId }, { invoiceId, amountCents, reasonCode: "requested_by_customer", ...extra });
}
const approve = (cookie: string, id: string) => post(approvePost, `/api/finance/refund-requests/${id}/approve`, cookie, { id });

async function stepUpLogin(email: string) {
  const s = await loginAs(email);
  await markSessionStepUp(s.token);
  return s;
}

describe("FT-19 / FT-20 refunds", () => {
  it("FT-19 FJ12-T1 CUSTOMER, SUPPORT and ADMIN cannot approve (403); nothing reaches Stripe", async () => {
    const c = await paidInvoice("fj12t1");
    const sup = await stepUpLogin(fx.users.support1.email);
    const created = await (await request(sup.cookie, c.account.id, c.invoice.id, 1000)).json();
    expect(created.status).toBe("PENDING_APPROVAL");
    for (const email of [fx.users.customerA.email, fx.users.support1.email, fx.users.admin1.email]) {
      const s = await stepUpLogin(email);
      expect((await approve(s.cookie, created.id)).status, email).toBe(403);
    }
    expect(fake.writes(/refunds/)).toHaveLength(0);
    // Customers cannot even create requests (staff route).
    const cu = await loginAs(fx.users.customerA.email);
    expect((await request(cu.cookie, c.account.id, c.invoice.id, 100)).status).toBe(403);
  });

  it("FT-20 FJ12-T2 FIN-1 approving their own request above the threshold → 403 (audited); FIN-2 → refund created", async () => {
    const c = await paidInvoice("fj12t2");
    const fin1 = await stepUpLogin(fx.users.finance1.email);
    const above = await (await request(fin1.cookie, c.account.id, c.invoice.id, 25_000)).json(); // threshold 20000
    const self = await approve(fin1.cookie, above.id);
    expect(self.status).toBe(403);
    expect(await fx.prisma.auditEvent.count({ where: { action: "access_denied", resourceId: above.id, actorId: fx.users.finance1.id } })).toBe(1);
    expect((await fx.prisma.refundRequest.findUniqueOrThrow({ where: { id: above.id } })).status).toBe("PENDING_APPROVAL");

    const fin2 = await stepUpLogin(fx.users.finance2.email);
    const ok = await approve(fin2.cookie, above.id);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body).toMatchObject({ status: "SUBMITTED", stripeRefundId: expect.stringMatching(/^re_/) });
    const call = fake.writes(/\/v1\/refunds$/)[0]!;
    expect(call.idempotencyKey).toBe(`refund:${c.invoice.id}:${above.id}`);
    expect(call.form).toMatchObject({ payment_intent: c.pi.id, amount: "25000", reason: "requested_by_customer" });
    expect(Object.keys(call.form).filter((k) => k.startsWith("metadata")).sort()).toEqual(["metadata[accountId]", "metadata[invoiceId]", "metadata[refundRequestId]"]);
    for (const action of ["refund_requested", "refund_approved", "refund_created"]) {
      expect(await fx.prisma.auditEvent.count({ where: { action, resourceId: above.id } }), action).toBe(1);
    }

    // At or below the threshold one Finance user may request and approve.
    const small = await (await request(fin1.cookie, c.account.id, c.invoice.id, 20_000)).json();
    expect((await approve(fin1.cookie, small.id)).status).toBe(200);
  });

  it("FT-20 FJ12-T3 no step-up → 403 STEP_UP_REQUIRED; amount above the refundable amount → 400", async () => {
    const c = await paidInvoice("fj12t3", 10_000);
    const fin = await loginAs(fx.users.finance1.email); // MFA done, no step-up
    const req = await (await request(fin.cookie, c.account.id, c.invoice.id, 4_000)).json();
    const noStep = await approve(fin.cookie, req.id);
    expect(noStep.status).toBe(403);
    expect((await noStep.json()).error.code).toBe("STEP_UP_REQUIRED");

    const tooMuch = await request(fin.cookie, c.account.id, c.invoice.id, 6_001); // 10000 - 4000 pending
    expect(tooMuch.status).toBe(400);
    expect((await tooMuch.json()).error.fields).toEqual([{ path: "amountCents", issue: "exceeds_refundable_amount" }]);
    expect((await request(fin.cookie, c.account.id, c.invoice.id, 6_000)).status).toBe(201);
    // Invoice of another account → 404 (no cross-account refunds).
    const other = await paidInvoice("fj12t3b");
    expect((await request(fin.cookie, c.account.id, other.invoice.id, 100)).status).toBe(404);
    // Unknown reason code / extra keys → 400.
    expect((await request(fin.cookie, c.account.id, c.invoice.id, 100, { reasonCode: "because" })).status).toBe(400);
    expect((await request(fin.cookie, c.account.id, c.invoice.id, 100, { stripeRefundId: "re_x" })).status).toBe(400);
  });

  it("FJ12-T4 approve retried after a lost Stripe response → one Stripe refund (same key) and one refund_created", async () => {
    const c = await paidInvoice("fj12t4");
    const fin = await stepUpLogin(fx.users.finance1.email);
    const req = await (await request(fin.cookie, c.account.id, c.invoice.id, 5_000)).json();
    fake.failNext(/POST \/v1\/refunds$/, "lost"); // Stripe creates the refund, the response is lost
    const first = await approve(fin.cookie, req.id);
    expect(first.status).toBe(500);
    expect((await fx.prisma.refundRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe("APPROVED");

    const retry = await approve(fin.cookie, req.id);
    expect(retry.status).toBe(200);
    const again = await approve(fin.cookie, req.id); // a third click is a no-op
    expect(again.status).toBe(200);
    expect([...fake.objects.values()].filter((o) => o.object === "refund")).toHaveLength(1);
    const keys = fake.writes(/\/v1\/refunds$/).map((w) => w.idempotencyKey);
    expect(new Set(keys)).toEqual(new Set([`refund:${c.invoice.id}:${req.id}`]));
    expect(await fx.prisma.auditEvent.count({ where: { action: "refund_created", resourceId: req.id } })).toBe(1);
    expect(await fx.prisma.auditEvent.count({ where: { action: "refund_approved", resourceId: req.id } })).toBe(1);
  });

  it("FJ12-T5 refund webhooks update the status once; one email; reject path audited", async () => {
    const c = await paidInvoice("fj12t5");
    const fin = await stepUpLogin(fx.users.finance1.email);
    const req = await (await request(fin.cookie, c.account.id, c.invoice.id, 3_000)).json();
    const { stripeRefundId } = await (await approve(fin.cookie, req.id)).json();
    const refund = fake.get(stripeRefundId);
    refund.status = "succeeded";
    refund.charge = "ch_fj12t5";
    await postSignedEvent(stripeEvent("refund.updated", { id: stripeRefundId, object: "refund" }));
    await postSignedEvent(stripeEvent("charge.refunded", { id: "ch_fj12t5", object: "charge" }));
    await processOnce({ maxEvents: 20 });
    await drainOutbox();
    expect((await fx.prisma.refundRequest.findUniqueOrThrow({ where: { id: req.id } })).status).toBe("SUCCEEDED");
    expect(await fx.prisma.auditEvent.count({ where: { action: "refund_succeeded", resourceId: req.id } })).toBe(1);
    expect(sentMailForTests().filter((m) => m.template === "refund_succeeded" && m.to === c.email)).toHaveLength(1);

    const pending = await (await request(fin.cookie, c.account.id, c.invoice.id, 1_000, { note: "NPI-CANARY-NAME" })).json();
    const rej = await post(rejectPost, `/api/finance/refund-requests/${pending.id}/reject`, fin.cookie, { id: pending.id }, { reasonCode: "not_eligible" });
    expect(rej.status).toBe(200);
    const audits = await fx.prisma.auditEvent.findMany({ where: { resourceId: pending.id } });
    expect(audits.map((a) => a.action).sort()).toEqual(["refund_rejected", "refund_requested"]);
    expect(JSON.stringify(audits)).not.toContain("NPI-CANARY-NAME"); // the note is never audited (A7)
    expect((await fx.prisma.refundRequest.findUniqueOrThrow({ where: { id: pending.id } })).note).toBe("NPI-CANARY-NAME");
  });

  it("FJ12-T5b refund.updated and charge.refunded processed CONCURRENTLY → one status change, one refund_succeeded", async () => {
    // Seen live: Stripe sends both events ~20 ms apart and two workers handled them at once.
    for (let round = 0; round < 3; round++) {
      const c = await paidInvoice(`fj12t5b${round}`);
      const fin = await stepUpLogin(fx.users.finance1.email);
      const req = await (await request(fin.cookie, c.account.id, c.invoice.id, 2_000)).json();
      const { stripeRefundId } = await (await approve(fin.cookie, req.id)).json();
      const refund = fake.get(stripeRefundId);
      refund.status = "succeeded";
      refund.charge = `ch_fj12t5b${round}`;
      await postSignedEvent(stripeEvent("refund.updated", { id: stripeRefundId, object: "refund" }));
      await postSignedEvent(stripeEvent("charge.refunded", { id: `ch_fj12t5b${round}`, object: "charge" }));
      await Promise.all([processOnce({ maxEvents: 1 }), processOnce({ maxEvents: 1 })]);
      await processOnce({ maxEvents: 20 });
      expect(await fx.prisma.auditEvent.count({ where: { action: "refund_succeeded", resourceId: req.id } }), `round ${round}`).toBe(1);
    }
  });

  it("FJ12-T6 alert: more than 5 approvals by one approver in a day → one RefundAlert row; queue lists pending", async () => {
    const approverEmail = `fj12-alert-${randomUUID().slice(0, 8)}@sec.example.test`;
    const approver = (await ensureUser(fx.prisma, { email: approverEmail, role: "FINANCE" })).user;
    const fin = await stepUpLogin(approverEmail);
    const requester = await stepUpLogin(fx.users.support1.email);
    for (let i = 0; i < 6; i++) {
      const c = await paidInvoice(`fj12a${i}`, 2_000);
      const r = await (await request(requester.cookie, c.account.id, c.invoice.id, 1_000)).json();
      expect((await approve(fin.cookie, r.id)).status).toBe(200);
    }
    const alerts = await fx.prisma.refundAlert.findMany({ where: { approverId: approver.id } });
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ kind: "count", count: 6 });

    const queue = await callRoute(queueGet, { url: "http://localhost:3000/api/finance/refund-requests", headers: { cookie: fin.cookie } });
    expect(queue.status).toBe(200);
    for (const row of (await queue.json()).requests) expect(Object.keys(row)).not.toContain("note");
  });
});
