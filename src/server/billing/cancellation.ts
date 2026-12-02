import "server-only";

import type { Role } from "@prisma/client";
import { write } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import { ConflictError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { loadOwnAccount, type RequestMeta } from "@/server/policy";
import { getStripe } from "@/server/payments/stripe-client";
import type { CancelReqInput } from "@/shared/schemas";

const LIVE = { NOT: { stripeStatus: { in: ["canceled", "incomplete_expired"] } } };

async function liveSubscription(accountId: string) {
  const sub = await prisma.subscription.findFirst({ where: { accountId, ...LIVE }, orderBy: { createdAt: "desc" } });
  if (!sub) throw new ConflictError("No active subscription");
  return sub;
}

async function auditAction(
  user: { id: string; role: Role },
  accountId: string,
  stripeSubscriptionId: string,
  action: "subscription_cancel_requested" | "subscription_reactivated" | "subscription_cancelled",
  meta: RequestMeta,
  reasonCode?: string,
) {
  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action,
      resourceType: "subscription",
      resourceId: stripeSubscriptionId,
      accountId,
      result: "success",
      metadata: { stripeObjectId: stripeSubscriptionId, ...(reasonCode ? { reasonCode } : {}) },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });
}

/**
 * Cancel at period end (docs/fintech/05 §6). We ask Stripe (idempotency key, P9); OUR state
 * changes only when the verified webhook arrives (CANCELS_AT_PERIOD_END). The optional note is
 * not stored anywhere and never audited (A7); only the reason code is.
 */
export async function requestCancelAtPeriodEnd(user: SessionUser, accountId: string, input: CancelReqInput, meta: RequestMeta) {
  const sub = await liveSubscription(accountId);
  await getStripe().subscriptions.update(
    sub.stripeSubscriptionId,
    { cancel_at_period_end: true },
    { idempotencyKey: `cancel:${sub.stripeSubscriptionId}:${meta.requestId}` },
  );
  await auditAction(user, accountId, sub.stripeSubscriptionId, "subscription_cancel_requested", meta, input.reasonCode);
  return { status: "cancellation_requested" as const };
}

export async function cancelOwnSubscription(user: SessionUser, input: CancelReqInput, meta: RequestMeta) {
  const account = await loadOwnAccount(user, "subscription:cancel-at-period-end", meta);
  return requestCancelAtPeriodEnd(user, account.id, input, meta);
}

/** Undo a pending cancellation before the period ends (docs/fintech/05 §6). */
export async function reactivateOwnSubscription(user: SessionUser, meta: RequestMeta) {
  const account = await loadOwnAccount(user, "subscription:reactivate", meta);
  const sub = await liveSubscription(account.id);
  if (!sub.cancelAtPeriodEnd) throw new ConflictError("Subscription is not scheduled to cancel");
  await getStripe().subscriptions.update(
    sub.stripeSubscriptionId,
    { cancel_at_period_end: false },
    { idempotencyKey: `reactivate:${sub.stripeSubscriptionId}:${meta.requestId}` },
  );
  await auditAction(user, account.id, sub.stripeSubscriptionId, "subscription_reactivated", meta);
  return { status: "reactivation_requested" as const };
}

/** Immediate cancellation (Finance, step-up via the route action; FJ11). */
export async function cancelNow(user: SessionUser, accountId: string, input: CancelReqInput, meta: RequestMeta) {
  const sub = await liveSubscription(accountId);
  await getStripe().subscriptions.cancel(sub.stripeSubscriptionId, {}, { idempotencyKey: `cancel-now:${sub.stripeSubscriptionId}:${meta.requestId}` });
  await auditAction(user, accountId, sub.stripeSubscriptionId, "subscription_cancelled", meta, input.reasonCode);
  return { status: "cancelled" as const };
}
