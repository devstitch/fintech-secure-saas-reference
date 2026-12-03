import "server-only";

import type { Prisma } from "@prisma/client";
import type { ApplyContext } from "@/server/billing/apply-subscription";

/** A claimed inbox row (no payload: handlers re-fetch the current object from Stripe, W7). */
export type ClaimedEvent = { id: string; stripeEventId: string; type: string; objectId: string; attempts: number };
export type Handler = (event: ClaimedEvent, now: Date) => Promise<void>;

export const ctxFor = (event: ClaimedEvent, now: Date): ApplyContext => ({
  inboxEventId: event.id,
  stripeEventId: event.stripeEventId,
  now,
});

/** Mark the event PROCESSED inside the handler's transaction (state + audit + outbox + this = once). */
export async function markProcessed(tx: Prisma.TransactionClient, inboxId: string, now: Date): Promise<void> {
  await tx.webhookEvent.update({
    where: { id: inboxId },
    data: { status: "PROCESSED", processedAt: now, nextAttemptAt: null, lastError: null },
  });
}
