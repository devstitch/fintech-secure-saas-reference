import "server-only";

import { applyStripeSubscription } from "@/server/billing/apply-subscription";
import { prisma } from "@/server/db/prisma";
import { getStripe } from "@/server/payments/stripe-client";
import { ctxFor, markProcessed, type Handler } from "./common";

/**
 * customer.subscription.created / .updated / .deleted (docs/fintech/05 §3):
 * retrieve the CURRENT subscription from Stripe (never trust the event snapshot or its order,
 * W7/FT-08), then apply it — state, audit, effects and PROCESSED in one transaction.
 */
export const handleSubscriptionEvent: Handler = async (event, now) => {
  const fetchedAt = new Date();
  const sub = await getStripe().subscriptions.retrieve(event.objectId);
  await prisma.$transaction(async (tx) => {
    await applyStripeSubscription(tx, sub, fetchedAt, ctxFor(event, now));
    await markProcessed(tx, event.id, now);
  });
};
