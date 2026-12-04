import "server-only";

import { write } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import { getLogger } from "@/server/logging";
import { emailEffect, queueEffect } from "@/server/notifications/outbox";
import { getStripe, type Stripe } from "@/server/payments/stripe-client";
import { markProcessed, type Handler } from "./common";

/**
 * charge.refunded / refund.updated (FJ12 build step 3): fetch the CURRENT refund(s) from Stripe and
 * move our RefundRequest to SUCCEEDED / FAILED once; audit refund_succeeded / refund_failed once;
 * one customer email on success. A refund we did not create is logged and ignored.
 */
async function applyRefunds(refunds: Stripe.Refund[], inboxId: string, stripeEventId: string, now: Date) {
  await prisma.$transaction(async (tx) => {
    for (const refund of refunds) {
      const req = await tx.refundRequest.findUnique({ where: { stripeRefundId: refund.id } });
      if (!req) {
        getLogger().warn({ type: "webhook", eventId: stripeEventId, reasonCode: "unknown_refund" }, "refund not created by this system");
        continue;
      }
      const target = refund.status === "succeeded" ? "SUCCEEDED" : refund.status === "failed" || refund.status === "canceled" ? "FAILED" : null;
      if (!target || req.status === target) continue;
      // Conditional update: charge.refunded and refund.updated can be processed concurrently. The
      // row lock makes the second transaction re-check the status and change (and audit) nothing.
      const { count } = await tx.refundRequest.updateMany({ where: { id: req.id, status: { not: target } }, data: { status: target } });
      if (count === 0) continue;
      await write(tx, {
        actorType: "stripe_webhook",
        action: target === "SUCCEEDED" ? "refund_succeeded" : "refund_failed",
        resourceType: "refund_request",
        resourceId: req.id,
        accountId: req.accountId,
        result: target === "SUCCEEDED" ? "success" : "failure",
        metadata: { refundId: refund.id, stripeObjectId: refund.id, amountCents: req.amountCents, eventId: stripeEventId },
      });
      if (target === "SUCCEEDED") await queueEffect(tx, inboxId, emailEffect("refund_succeeded", req.accountId, refund.id));
    }
    await markProcessed(tx, inboxId, now);
  });
}

export const handleRefundUpdated: Handler = async (event, now) => {
  const refund = await getStripe().refunds.retrieve(event.objectId);
  await applyRefunds([refund], event.id, event.stripeEventId, now);
};

export const handleChargeRefunded: Handler = async (event, now) => {
  const list = await getStripe().refunds.list({ charge: event.objectId, limit: 100 });
  await applyRefunds(list.data, event.id, event.stripeEventId, now);
};
