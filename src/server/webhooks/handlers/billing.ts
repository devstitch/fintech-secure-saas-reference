import "server-only";

import type { Prisma } from "@prisma/client";
import { write } from "@/server/audit/audit";
import {
  RetryableWebhookError,
  applyStripeSubscription,
  lockAccountByCustomer,
  lockAccountById,
  setEntitlement,
  type ApplyContext,
} from "@/server/billing/apply-subscription";
import { prisma } from "@/server/db/prisma";
import { emailEffect, queueEffect } from "@/server/notifications/outbox";
import { getStripe, type Stripe } from "@/server/payments/stripe-client";
import { ctxFor, markProcessed, type Handler } from "./common";

/** `invoice.payments` (the payment intent we refund against) is only returned when expanded. */
const INVOICE_EXPAND = { expand: ["payments"] };

type Tx = Prisma.TransactionClient;
const idOf = (v: string | { id: string } | null | undefined) => (typeof v === "string" ? v : (v?.id ?? null));

const audit = (tx: Tx, ctx: ApplyContext, accountId: string, action: Parameters<typeof write>[1]["action"], resourceType: string, resourceId: string, extra: Record<string, string | number | null> = {}) =>
  write(tx, {
    actorType: "stripe_webhook",
    action,
    resourceType,
    resourceId,
    accountId,
    result: "success",
    metadata: { stripeObjectId: resourceId, eventId: ctx.stripeEventId, ...extra },
  });

/** Card display metadata FROM Stripe's API (brand, last4, exp m/y) — never from a client (P1). */
async function fetchCardDisplay(paymentMethodId: string | null) {
  if (!paymentMethodId) return null;
  const pm = await getStripe().paymentMethods.retrieve(paymentMethodId);
  const card = pm.card;
  return card ? { pmId: pm.id, brand: card.brand, last4: card.last4, expMonth: card.exp_month, expYear: card.exp_year } : null;
}

async function saveCardDisplay(tx: Tx, accountId: string, card: Awaited<ReturnType<typeof fetchCardDisplay>>) {
  if (!card) return;
  const data = { brand: card.brand, last4: card.last4, expMonth: card.expMonth, expYear: card.expYear, stripePaymentMethodId: card.pmId };
  await tx.paymentMethodDisplay.upsert({ where: { accountId }, create: { accountId, ...data }, update: data });
}

/**
 * checkout.session.completed: link the Stripe customer/subscription to the account named by
 * client_reference_id — only if the session's customer is the one WE created for that account
 * (a session can never move access to another account, FT-13). Entitlement comes from the
 * subscription's current state (PENDING_ACTIVATION until paid).
 */
export const handleCheckoutCompleted: Handler = async (event, now) => {
  const stripe = getStripe();
  const session = await stripe.checkout.sessions.retrieve(event.objectId);
  const accountId = session.client_reference_id;
  const customerId = idOf(session.customer);
  const subscriptionId = idOf(session.subscription);
  if (!accountId || !customerId) throw new RetryableWebhookError("session_unlinked");
  const fetchedAt = new Date();
  const sub = subscriptionId ? await stripe.subscriptions.retrieve(subscriptionId) : null;
  const card = await fetchCardDisplay(idOf(sub?.default_payment_method as string | null));
  const ctx = ctxFor(event, now);
  await prisma.$transaction(async (tx) => {
    const account = await lockAccountById(tx, accountId);
    if (account.stripeCustomerId !== customerId) throw new RetryableWebhookError("customer_mismatch");
    const already = await tx.auditEvent.findFirst({ where: { action: "checkout_completed", resourceId: session.id }, select: { id: true } });
    if (!already) await audit(tx, ctx, account.id, "checkout_completed", "checkout_session", session.id);
    if (sub) {
      await applyStripeSubscription(tx, sub, fetchedAt, ctx);
      await saveCardDisplay(tx, account.id, card);
    } else if (account.entitlement === "NONE") {
      await setEntitlement(tx, account, "PENDING_ACTIVATION", ctx, session.id);
    }
    await markProcessed(tx, event.id, now);
  });
};

async function upsertInvoice(tx: Tx, accountId: string, inv: Stripe.Invoice, failureCode: string | null) {
  const pi = idOf(inv.payments?.data?.[0]?.payment?.payment_intent as string | null);
  const data = {
    accountId,
    stripePaymentIntentId: pi,
    amountDueCents: inv.amount_due,
    amountPaidCents: inv.amount_paid,
    currency: inv.currency,
    status: inv.status ?? "unknown",
    failureCode,
    hostedInvoiceUrl: inv.hosted_invoice_url ?? null,
    periodStart: new Date(inv.period_start * 1000),
    periodEnd: new Date(inv.period_end * 1000),
  };
  const existing = await tx.invoice.findUnique({ where: { stripeInvoiceId: inv.id! } });
  const row = await tx.invoice.upsert({ where: { stripeInvoiceId: inv.id! }, create: { stripeInvoiceId: inv.id!, ...data }, update: data });
  return { row, previousStatus: existing?.status ?? null, previousFailure: existing?.failureCode ?? null };
}

function subscriptionIdOf(inv: Stripe.Invoice): string | null {
  return idOf(inv.parent?.subscription_details?.subscription as string | null);
}

/** invoice.paid → record; state follows the current subscription (ACTIVE again after a failure). */
export const handleInvoicePaid: Handler = async (event, now) => {
  const stripe = getStripe();
  const inv = await stripe.invoices.retrieve(event.objectId, INVOICE_EXPAND);
  const subId = subscriptionIdOf(inv);
  const fetchedAt = new Date();
  const sub = subId ? await stripe.subscriptions.retrieve(subId) : null;
  const card = await fetchCardDisplay(idOf(sub?.default_payment_method as string | null));
  const ctx = ctxFor(event, now);
  await prisma.$transaction(async (tx) => {
    const account = await lockAccountByCustomer(tx, idOf(inv.customer as string)!);
    const { row, previousStatus } = await upsertInvoice(tx, account.id, inv, null);
    if (inv.status === "paid" && previousStatus !== "paid") {
      await audit(tx, ctx, account.id, "payment_succeeded", "invoice", inv.id!, { amountCents: row.amountPaidCents, currency: row.currency });
    }
    if (sub) await applyStripeSubscription(tx, sub, fetchedAt, ctx);
    else if (account.entitlement === "GRACE" || account.entitlement === "SUSPENDED") await setEntitlement(tx, account, "ACTIVE", ctx, inv.id!);
    await saveCardDisplay(tx, account.id, card);
    await markProcessed(tx, event.id, now);
  });
};

/** invoice.payment_failed → failure code (Stripe code only), GRACE (graceUntil set once), one email. */
export const handleInvoicePaymentFailed: Handler = async (event, now) => {
  const stripe = getStripe();
  const inv = await stripe.invoices.retrieve(event.objectId, INVOICE_EXPAND);
  const piId = idOf(inv.payments?.data?.[0]?.payment?.payment_intent as string | null);
  const pi = piId ? await stripe.paymentIntents.retrieve(piId) : null;
  const failureCode = pi?.last_payment_error?.code ?? "payment_failed";
  const ctx = ctxFor(event, now);
  await prisma.$transaction(async (tx) => {
    const account = await lockAccountByCustomer(tx, idOf(inv.customer as string)!);
    const { previousFailure } = await upsertInvoice(tx, account.id, inv, failureCode);
    if (inv.status !== "paid") {
      if (!previousFailure) await audit(tx, ctx, account.id, "payment_failed", "invoice", inv.id!, { reasonCode: failureCode });
      if (account.entitlement !== "SUSPENDED" && account.entitlement !== "CANCELLED") {
        await setEntitlement(tx, account, "GRACE", ctx, inv.id!);
      }
      await queueEffect(tx, event.id, emailEffect("payment_failed", account.id, inv.id!));
    }
    await markProcessed(tx, event.id, now);
  });
};

/** invoice.payment_action_required → ask the customer to authenticate on Stripe's hosted page. */
export const handleInvoiceActionRequired: Handler = async (event, now) => {
  const inv = await getStripe().invoices.retrieve(event.objectId, INVOICE_EXPAND);
  const ctx = ctxFor(event, now);
  await prisma.$transaction(async (tx) => {
    const account = await lockAccountByCustomer(tx, idOf(inv.customer as string)!);
    await upsertInvoice(tx, account.id, inv, "authentication_required");
    const queued = await queueEffect(tx, event.id, emailEffect("payment_action_required", account.id, inv.id!));
    if (queued) await audit(tx, ctx, account.id, "payment_action_required", "invoice", inv.id!);
    await markProcessed(tx, event.id, now);
  });
};

/** charge.dispute.created → Dispute row for Finance (A5); audited once. */
export const handleDisputeCreated: Handler = async (event, now) => {
  const stripe = getStripe();
  const dispute = await stripe.disputes.retrieve(event.objectId);
  const charge = await stripe.charges.retrieve(idOf(dispute.charge as string)!);
  const ctx = ctxFor(event, now);
  await prisma.$transaction(async (tx) => {
    const account = await lockAccountByCustomer(tx, idOf(charge.customer as string)!);
    const piId = idOf(charge.payment_intent as string | null);
    const invoice = piId ? await tx.invoice.findFirst({ where: { stripePaymentIntentId: piId }, select: { id: true } }) : null;
    const existing = await tx.dispute.findUnique({ where: { stripeDisputeId: dispute.id } });
    const data = { accountId: account.id, invoiceId: invoice?.id ?? null, stripeChargeId: charge.id, amountCents: dispute.amount, currency: dispute.currency, status: dispute.status, reason: dispute.reason };
    await tx.dispute.upsert({ where: { stripeDisputeId: dispute.id }, create: { stripeDisputeId: dispute.id, ...data }, update: data });
    if (!existing) await audit(tx, ctx, account.id, "dispute_opened", "dispute", dispute.id, { amountCents: dispute.amount, currency: dispute.currency });
    await markProcessed(tx, event.id, now);
  });
};
