import "server-only";

import type { Prisma } from "@prisma/client";
import { write } from "@/server/audit/audit";
import { getEnv } from "@/server/config/env";
import { prisma } from "@/server/db/prisma";
import { ConflictError, NotFoundError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { FINANCIAL_AUDIT_ACTIONS, isFinancialEventType, type RequestMeta } from "@/server/policy";
import { getStripe } from "@/server/payments/stripe-client";
import { HANDLED_STRIPE_EVENTS } from "@/server/webhooks/event-types";
import { recordStripeEvent } from "@/server/webhooks/inbox";
import type { AuditQueryInput, WebhookHistoryQueryInput, WebhookRecoverInput, WebhookReplayInput } from "@/shared/schemas";

/**
 * Operations (FJ13, docs/fintech/08, docs/fintech/06 §4, W10).
 * Finance sees financial audit actions / financial webhook types only; Admin sees all.
 * Replay and recovery are ADMIN + step-up (route action) and audited.
 */
const FINANCIAL_EVENT_PREFIXES = ["checkout.session.", "customer.subscription.", "invoice.", "charge.", "refund.", "payment_intent."];

export async function auditExplorer(user: SessionUser, q: AuditQueryInput) {
  const where: Prisma.AuditEventWhereInput = {
    ...(q.action ? { action: q.action } : {}),
    ...(q.accountId ? { accountId: q.accountId } : {}),
    ...(q.actorId ? { actorId: q.actorId } : {}),
    ...(q.from || q.to ? { at: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lt: new Date(q.to) } : {}) } } : {}),
  };
  if (user.role === "FINANCE") {
    where.AND = [{ action: { in: [...FINANCIAL_AUDIT_ACTIONS] } }];
  }
  const rows = await prisma.auditEvent.findMany({ where, orderBy: [{ at: "desc" }, { id: "desc" }], skip: (q.page - 1) * q.size, take: q.size });
  // IP addresses stay out of the explorer (data minimisation); metadata is already allowlisted.
  return rows.map((r) => ({
    id: r.id,
    at: r.at.toISOString(),
    actorType: r.actorType,
    actorId: r.actorId,
    actorRole: r.actorRole,
    action: r.action,
    resourceType: r.resourceType,
    resourceId: r.resourceId,
    accountId: r.accountId,
    result: r.result,
    metadata: r.metadata,
    requestId: r.requestId,
  }));
}

export async function webhookHistory(user: SessionUser, q: WebhookHistoryQueryInput) {
  const where: Prisma.WebhookEventWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.type ? { type: q.type } : {}),
  };
  if (user.role === "FINANCE") {
    where.OR = FINANCIAL_EVENT_PREFIXES.map((p) => ({ type: { startsWith: p } }));
  }
  const rows = await prisma.webhookEvent.findMany({ where, orderBy: { receivedAt: "desc" }, skip: (q.page - 1) * q.size, take: q.size });
  return rows
    .filter((r) => user.role !== "FINANCE" || isFinancialEventType(r.type))
    .map((r) => ({
      id: r.id,
      stripeEventId: r.stripeEventId,
      type: r.type,
      objectId: r.objectId,
      status: r.status,
      attempts: r.attempts,
      receivedAt: r.receivedAt.toISOString(),
      processedAt: r.processedAt?.toISOString() ?? null,
      nextAttemptAt: r.nextAttemptAt?.toISOString() ?? null,
      lastError: r.lastError,
    }));
}

/**
 * Re-enqueue a DEAD event (W10). Only DEAD events can be replayed, so a second replay of the
 * same event is refused (409) and nothing runs twice. The written reason is required as a
 * deliberate step but never stored in the audit trail (free text, A7); the audit row records who,
 * which event and when.
 */
export async function replayDeadEvent(user: SessionUser, inboxId: string, _input: WebhookReplayInput, meta: RequestMeta) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "WebhookEvent" WHERE id = ${inboxId} FOR UPDATE`;
    const row = await tx.webhookEvent.findUnique({ where: { id: inboxId } });
    if (!row) throw new NotFoundError();
    if (row.status !== "DEAD") throw new ConflictError("Only dead-lettered events can be replayed");
    await tx.webhookEvent.update({ where: { id: inboxId }, data: { status: "RECEIVED", attempts: 0, nextAttemptAt: null, lastError: null } });
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "webhook_replayed",
      resourceType: "webhook_event",
      resourceId: inboxId,
      result: "success",
      metadata: { eventId: row.stripeEventId },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
    return { id: inboxId, status: "RECEIVED" as const };
  });
}

/**
 * Recovery after an outage (W10, FT-11): list events Stripe could not deliver in the window
 * (delivery_success=false) for the types we handle, and insert the missing ones into the inbox.
 * The inbox's unique stripeEventId means already-recorded events are skipped; the worker then
 * processes each once. Events from the other Stripe mode are ignored (W15).
 */
export async function recoverUndelivered(user: SessionUser, input: WebhookRecoverInput, meta: RequestMeta) {
  const production = getEnv().NODE_ENV === "production";
  let found = 0;
  let inserted = 0;
  for await (const event of getStripe().events.list({
    delivery_success: false,
    created: { gte: Math.floor(new Date(input.from).getTime() / 1000), lte: Math.floor(new Date(input.to).getTime() / 1000) },
    types: [...HANDLED_STRIPE_EVENTS],
    limit: 100,
  })) {
    found += 1;
    if (event.livemode !== production) continue;
    const { outcome } = await recordStripeEvent(event);
    if (outcome === "recorded") inserted += 1;
  }
  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "webhook_recovery_run",
      resourceType: "webhook_event",
      result: "success",
      metadata: { resultCount: inserted, attempt: found },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });
  return { found, inserted };
}
