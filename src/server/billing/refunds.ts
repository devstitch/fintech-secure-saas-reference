import "server-only";

import { randomUUID } from "node:crypto";
import type { Prisma, RefundRequestStatus } from "@prisma/client";
import { deny, write } from "@/server/audit/audit";
import { getEnv } from "@/server/config/env";
import { prisma } from "@/server/db/prisma";
import { ConflictError, ForbiddenError, NotFoundError, ValidationFailedError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { getLogger } from "@/server/logging";
import { can, loadAccountForStaff, type RequestMeta } from "@/server/policy";
import { getStripe } from "@/server/payments/stripe-client";
import type { RefundRejectBodyInput, RefundRequestBodyInput } from "@/shared/schemas";

/**
 * Refunds with separation of duties (FJ12, docs/fintech/05 §7, F07, P9, P11, ADR-004).
 * - Request (SUPPORT/FINANCE): pending request; amount <= refundable.
 * - Approve (FINANCE, step-up via the route action): above the threshold approver != requester;
 *   refundable re-checked under row locks; Stripe call with the request's STABLE idempotency key
 *   refund:<invoiceId>:<refundRequestId>, so a retried approval can never refund twice (FJ12-T4).
 * - Every step audited. The note is stored on the request only, never audited (A7).
 */
type Tx = Prisma.TransactionClient;

/** Statuses that consume the refundable amount (A3). */
const IN_FLIGHT: RefundRequestStatus[] = ["PENDING_APPROVAL", "APPROVED", "SUBMITTED", "SUCCEEDED"];

async function refundable(tx: Tx, invoiceId: string, excludeRequestId?: string): Promise<number> {
  const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, select: { amountPaidCents: true } });
  const used = await tx.refundRequest.aggregate({
    where: { invoiceId, status: { in: IN_FLIGHT }, ...(excludeRequestId ? { NOT: { id: excludeRequestId } } : {}) },
    _sum: { amountCents: true },
  });
  return invoice.amountPaidCents - (used._sum.amountCents ?? 0);
}

const STRIPE_REASON = new Map<string, "duplicate" | "fraudulent" | "requested_by_customer">([
  ["duplicate", "duplicate"],
  ["fraudulent", "fraudulent"],
  ["requested_by_customer", "requested_by_customer"],
  ["service_issue", "requested_by_customer"],
]);

export async function createRefundRequest(user: SessionUser, accountId: string, input: RefundRequestBodyInput, meta: RequestMeta) {
  const account = await loadAccountForStaff(user, accountId, "refund:request", meta);
  const id = randomUUID();
  return prisma.$transaction(async (tx) => {
    // Lock the invoice so concurrent requests cannot together exceed the paid amount.
    const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM "Invoice" WHERE id = ${input.invoiceId} AND "accountId" = ${account.id} FOR UPDATE`;
    if (!rows[0]) throw new NotFoundError();
    if (input.amountCents > (await refundable(tx, input.invoiceId))) {
      throw new ValidationFailedError([{ path: "amountCents", issue: "exceeds_refundable_amount" }]);
    }
    const request = await tx.refundRequest.create({
      data: {
        id,
        accountId: account.id,
        invoiceId: input.invoiceId,
        amountCents: input.amountCents,
        reasonCode: input.reasonCode,
        note: input.note ?? null,
        requestedById: user.id,
        idempotencyKey: `refund:${input.invoiceId}:${id}`,
      },
    });
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "refund_requested",
      resourceType: "refund_request",
      resourceId: request.id,
      accountId: account.id,
      result: "success",
      metadata: { amountCents: request.amountCents, reasonCode: request.reasonCode, requestedBy: user.id },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
    return { id: request.id, status: request.status, amountCents: request.amountCents };
  });
}

export async function listRefundQueue() {
  const rows = await prisma.refundRequest.findMany({ where: { status: { in: ["PENDING_APPROVAL", "APPROVED"] } }, orderBy: { createdAt: "asc" }, take: 100 });
  return rows.map((r) => ({
    id: r.id,
    accountId: r.accountId,
    invoiceId: r.invoiceId,
    amountCents: r.amountCents,
    reasonCode: r.reasonCode,
    status: r.status,
    requestedById: r.requestedById,
    needsSecondApprover: r.amountCents > getEnv().REFUND_DUAL_APPROVAL_THRESHOLD_CENTS,
    createdAt: r.createdAt.toISOString(),
  }));
}

/** Alert when one approver exceeds the daily count/amount limits (FJ12 build step 4). */
async function checkRefundAlert(approverId: string, now: Date) {
  const day = now.toISOString().slice(0, 10);
  const start = new Date(`${day}T00:00:00.000Z`);
  const agg = await prisma.refundRequest.aggregate({
    where: { approvedById: approverId, decidedAt: { gte: start }, status: { in: ["APPROVED", "SUBMITTED", "SUCCEEDED"] } },
    _count: { id: true },
    _sum: { amountCents: true },
  });
  const env = getEnv();
  const count = agg._count.id;
  const total = agg._sum.amountCents ?? 0;
  const kinds = [count > env.REFUND_ALERT_MAX_COUNT_PER_DAY ? "count" : null, total > env.REFUND_ALERT_MAX_CENTS_PER_DAY ? "amount" : null].filter(Boolean) as string[];
  for (const kind of kinds) {
    const created = await prisma.refundAlert.createMany({ data: [{ approverId, day, kind, count, totalCents: total }], skipDuplicates: true });
    if (created.count) getLogger().warn({ type: "security", event: "refund_alert", kind, approverId, day, count }, "refund alert");
  }
}

/**
 * Approve + execute. Safe to call again for the same request (retry after a lost response):
 * an APPROVED-but-not-submitted request resumes with the SAME idempotency key.
 */
export async function approveRefund(user: SessionUser, requestId: string, meta: RequestMeta) {
  const now = new Date();
  const threshold = getEnv().REFUND_DUAL_APPROVAL_THRESHOLD_CENTS;
  const approved = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "RefundRequest" WHERE id = ${requestId} FOR UPDATE`;
    const req = await tx.refundRequest.findUnique({ where: { id: requestId }, include: { invoice: true } });
    if (!req) throw new NotFoundError();
    if (req.status === "SUBMITTED" || req.status === "SUCCEEDED") return { req, resume: false, done: true };
    if (req.status === "APPROVED") {
      if (req.approvedById !== user.id) throw new ConflictError("Refund is being executed by another approver");
      return { req, resume: true, done: false };
    }
    if (req.status !== "PENDING_APPROVAL") throw new ConflictError("Refund request is closed");
    const ctx = { refund: { requestedById: req.requestedById, amountCents: req.amountCents, dualApprovalThresholdCents: threshold } };
    if (!can(user, "refund:approve", undefined, ctx)) {
      await deny(tx, user, { resourceType: "refund_request", resourceId: req.id, accountId: req.accountId }, { requestId: meta.requestId, ip: meta.ip ?? null, metadata: { attemptedAction: "refund:approve" } });
      return { req, denied: true as const };
    }
    await tx.$queryRaw`SELECT id FROM "Invoice" WHERE id = ${req.invoiceId} FOR UPDATE`;
    if (req.amountCents > (await refundable(tx, req.invoiceId, req.id))) {
      throw new ValidationFailedError([{ path: "amountCents", issue: "exceeds_refundable_amount" }]);
    }
    await tx.refundRequest.update({ where: { id: req.id }, data: { status: "APPROVED", approvedById: user.id, decidedAt: now } });
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "refund_approved",
      resourceType: "refund_request",
      resourceId: req.id,
      accountId: req.accountId,
      result: "success",
      metadata: { amountCents: req.amountCents, reasonCode: req.reasonCode, requestedBy: req.requestedById, approvedBy: user.id },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
    return { req, resume: true, done: false };
  });
  // The denial row must commit, so the 403 is thrown after the transaction.
  if ("denied" in approved) throw new ForbiddenError();
  const { req } = approved;
  if (approved.done) return { id: req.id, status: req.status, stripeRefundId: req.stripeRefundId };
  if (!req.invoice.stripePaymentIntentId) throw new ConflictError("Invoice has no payment to refund");

  const refund = await getStripe().refunds.create(
    {
      payment_intent: req.invoice.stripePaymentIntentId,
      amount: req.amountCents,
      reason: STRIPE_REASON.get(req.reasonCode) ?? "requested_by_customer",
      metadata: { refundRequestId: req.id, invoiceId: req.invoiceId, accountId: req.accountId },
    },
    { idempotencyKey: req.idempotencyKey },
  );
  const result = await prisma.$transaction(async (tx) => {
    const current = await tx.refundRequest.findUniqueOrThrow({ where: { id: req.id } });
    if (current.status !== "APPROVED") return current; // a concurrent retry already recorded it
    const updated = await tx.refundRequest.update({ where: { id: req.id }, data: { status: "SUBMITTED", stripeRefundId: refund.id } });
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "refund_created",
      resourceType: "refund_request",
      resourceId: req.id,
      accountId: req.accountId,
      result: "success",
      metadata: { refundId: refund.id, stripeObjectId: refund.id, amountCents: req.amountCents, approvedBy: user.id },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
    return updated;
  });
  await checkRefundAlert(user.id, now);
  return { id: result.id, status: result.status, stripeRefundId: result.stripeRefundId };
}

export async function rejectRefund(user: SessionUser, requestId: string, input: RefundRejectBodyInput, meta: RequestMeta) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "RefundRequest" WHERE id = ${requestId} FOR UPDATE`;
    const req = await tx.refundRequest.findUnique({ where: { id: requestId } });
    if (!req) throw new NotFoundError();
    if (req.status !== "PENDING_APPROVAL") throw new ConflictError("Refund request is closed");
    await tx.refundRequest.update({ where: { id: req.id }, data: { status: "REJECTED", approvedById: user.id, decidedAt: new Date() } });
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "refund_rejected",
      resourceType: "refund_request",
      resourceId: req.id,
      accountId: req.accountId,
      result: "success",
      metadata: { reasonCode: input.reasonCode },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
    return { id: req.id, status: "REJECTED" as const };
  });
}
