import "server-only";

import { prisma } from "@/server/db/prisma";
import type { Stripe } from "@/server/payments/stripe-client";
import { isHandledStripeEvent } from "./event-types";

export type InboxResult = { outcome: "recorded" | "duplicate" | "ignored"; inboxId: string | null };

/**
 * W3: record the verified event in the inbox BEFORE returning 2xx. The unique stripeEventId makes
 * duplicate deliveries (and concurrent ones) collapse into one row at the database level.
 * No payload is stored: the worker re-fetches the current object from Stripe (W7, FT-04).
 */
export async function recordStripeEvent(event: Stripe.Event): Promise<InboxResult> {
  const object = event.data.object as { id?: unknown };
  const handled = isHandledStripeEvent(event.type);
  // INSERT … ON CONFLICT DO NOTHING: a duplicate (even a concurrent one) is a normal outcome,
  // not an error — Stripe delivers at least once (W3, FT-06).
  const { count } = await prisma.webhookEvent.createMany({
    data: [
      {
        provider: "stripe",
        stripeEventId: event.id,
        type: event.type,
        objectId: typeof object.id === "string" ? object.id : "unknown",
        livemode: event.livemode,
        stripeCreatedAt: new Date(event.created * 1000),
        status: handled ? "RECEIVED" : "IGNORED",
      },
    ],
    skipDuplicates: true,
  });
  if (count === 0) return { outcome: "duplicate", inboxId: null };
  const row = await prisma.webhookEvent.findUniqueOrThrow({ where: { stripeEventId: event.id }, select: { id: true } });
  return { outcome: handled ? "recorded" : "ignored", inboxId: row.id };
}
