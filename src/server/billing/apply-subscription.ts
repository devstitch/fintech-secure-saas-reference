import "server-only";

import type { Entitlement, Prisma } from "@prisma/client";
import { write } from "@/server/audit/audit";
import { getEnv } from "@/server/config/env";
import { emailEffect, queueEffect } from "@/server/notifications/outbox";
import type { Stripe } from "@/server/payments/stripe-client";
import { mapSubscriptionStatus, nextGraceUntil } from "./subscription-state";

/** A failure the worker should retry (e.g. the account is not linked yet). */
export class RetryableWebhookError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "RetryableWebhookError";
  }
}

type Tx = Prisma.TransactionClient;
export type ApplyContext = { inboxEventId: string; stripeEventId: string; now: Date };

/** Lock the account row for this Stripe customer: events for one account apply one at a time. */
export async function lockAccountByCustomer(tx: Tx, stripeCustomerId: string) {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "Account" WHERE "stripeCustomerId" = ${stripeCustomerId} FOR UPDATE`;
  const id = rows[0]?.id;
  if (!id) throw new RetryableWebhookError("account_not_linked");
  return tx.account.findUniqueOrThrow({ where: { id } });
}

export async function lockAccountById(tx: Tx, accountId: string) {
  await tx.$queryRaw`SELECT id FROM "Account" WHERE id = ${accountId} FOR UPDATE`;
  return tx.account.findUniqueOrThrow({ where: { id: accountId } });
}

const auditBase = (ctx: ApplyContext, accountId: string) => ({
  actorType: "stripe_webhook" as const,
  accountId,
  result: "success" as const,
  requestId: null,
});

/**
 * Write an entitlement change (state + graceUntil) and audit it — only if something changed, so a
 * repeated or reordered event produces no second audit row (W5, FT-06, FT-08).
 */
export async function setEntitlement(
  tx: Tx,
  account: { id: string; entitlement: Entitlement; graceUntil: Date | null },
  target: Entitlement,
  ctx: ApplyContext,
  stripeObjectId: string,
): Promise<boolean> {
  const graceUntil = nextGraceUntil({
    entitlement: target,
    currentGraceUntil: account.graceUntil,
    now: ctx.now,
    graceDays: getEnv().BILLING_GRACE_PERIOD_DAYS,
  });
  const graceChanged = (graceUntil?.getTime() ?? null) !== (account.graceUntil?.getTime() ?? null);
  if (target === account.entitlement && !graceChanged) return false;
  await tx.account.update({ where: { id: account.id }, data: { entitlement: target, graceUntil, version: { increment: 1 } } });
  if (target !== account.entitlement) {
    await write(tx, {
      ...auditBase(ctx, account.id),
      action: "entitlement_changed",
      resourceType: "account",
      resourceId: account.id,
      metadata: { previousState: account.entitlement, newState: target, stripeObjectId, eventId: ctx.stripeEventId },
    });
  }
  return true;
}

function periodEnd(sub: Stripe.Subscription): Date {
  const end = sub.items?.data?.[0]?.current_period_end;
  return new Date((typeof end === "number" ? end : Math.floor(Date.now() / 1000)) * 1000);
}

/**
 * Apply Stripe's CURRENT subscription object (fetched by the handler, W7) to our DB:
 * subscription row, entitlement, audit — all in the caller's transaction. A snapshot fetched
 * earlier than what is stored is ignored (two workers racing on reordered events, FT-08).
 */
export async function applyStripeSubscription(tx: Tx, sub: Stripe.Subscription, fetchedAt: Date, ctx: ApplyContext) {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const account = await lockAccountByCustomer(tx, customerId);
  const priceId = sub.items?.data?.[0]?.price?.id;
  const plan = priceId ? await tx.plan.findUnique({ where: { stripePriceId: priceId } }) : null;
  if (!plan) throw new RetryableWebhookError("unknown_price");

  const existing = await tx.subscription.findUnique({ where: { stripeSubscriptionId: sub.id } });
  if (existing && existing.stripeUpdatedAt >= fetchedAt) {
    return { accountId: account.id, changed: false };
  }
  const data = {
    accountId: account.id,
    planId: plan.id,
    stripeStatus: sub.status,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    currentPeriodEnd: periodEnd(sub),
    stripeUpdatedAt: fetchedAt,
  };
  await tx.subscription.upsert({ where: { stripeSubscriptionId: sub.id }, create: { stripeSubscriptionId: sub.id, ...data }, update: data });

  const subChanged = !existing || existing.stripeStatus !== sub.status || existing.cancelAtPeriodEnd !== sub.cancel_at_period_end || existing.planId !== plan.id;
  if (subChanged) {
    const action = !existing
      ? "subscription_created"
      : sub.status === "canceled" && existing.stripeStatus !== "canceled"
        ? "subscription_cancelled"
        : "subscription_updated";
    await write(tx, {
      ...auditBase(ctx, account.id),
      action,
      resourceType: "subscription",
      resourceId: sub.id,
      metadata: { previousState: existing?.stripeStatus ?? null, newState: sub.status, stripeObjectId: sub.id, eventId: ctx.stripeEventId },
    });
  }

  const target = mapSubscriptionStatus({ status: sub.status, cancelAtPeriodEnd: sub.cancel_at_period_end, graceUntil: account.graceUntil, now: ctx.now });
  const entitlementChanged = await setEntitlement(tx, account, target, ctx, sub.id);
  if (entitlementChanged && target === "ACTIVE" && account.entitlement !== "GRACE" && account.entitlement !== "SUSPENDED") {
    await queueEffect(tx, ctx.inboxEventId, emailEffect("subscription_activated", account.id, sub.id));
  }
  if (entitlementChanged && target === "CANCELLED") {
    await queueEffect(tx, ctx.inboxEventId, emailEffect("subscription_cancelled", account.id, sub.id));
  }
  return { accountId: account.id, changed: subChanged || entitlementChanged };
}
