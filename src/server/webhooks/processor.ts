import "server-only";

import { write } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import { getLogger } from "@/server/logging";
import { HANDLERS, type ClaimedEvent } from "./handlers";

/**
 * Webhook processor (FJ8, docs/fintech/06 W5–W9, ADR-003/006).
 *
 * claim: one SQL statement picks the next due event with FOR UPDATE SKIP LOCKED and sets
 * PROCESSING + a lease (two workers never take the same row, FJ8-T6). An expired lease (worker
 * died mid-way) makes the event claimable again — handlers are idempotent, so that is safe.
 * success: the handler applies state + audit + outbox AND marks the event PROCESSED in ONE
 * transaction — the change happens exactly once or not at all (W5).
 * failure: RETRY with backoff 1m, 5m, 15m, 1h, 3h, 6h, 12h, 24h → DEAD after 8 attempts with a
 * sanitised error (class + code; never a message or payload) and webhook_dead_lettered (W9, W14).
 */
export const MAX_ATTEMPTS = 8;
export const BACKOFF_MINUTES = [1, 5, 15, 60, 180, 360, 720, 1440] as const;
const LEASE_MS = 5 * 60_000;

/** Class + code only: messages can contain object data. */
export function sanitiseError(error: unknown): string {
  if (!(error instanceof Error)) return "UnknownError";
  const code = (error as { code?: unknown }).code;
  const safeCode = typeof code === "string" && /^[A-Za-z0-9_.-]{1,40}$/.test(code) ? `:${code}` : "";
  // Stripe SDK errors keep their class in `type` (e.g. StripeInvalidRequestError); `name` is "Error".
  const type = (error as { type?: unknown }).type;
  const cls = typeof type === "string" && /^Stripe[A-Za-z]{1,40}Error$/.test(type) ? type : error.name || "Error";
  return `${cls}${safeCode}`.slice(0, 80);
}

async function claimNext(now: Date): Promise<ClaimedEvent | null> {
  const lease = new Date(now.getTime() + LEASE_MS);
  const rows = await prisma.$queryRaw<ClaimedEvent[]>`
    UPDATE "WebhookEvent" SET status = 'PROCESSING', attempts = attempts + 1, "nextAttemptAt" = ${lease}
    WHERE id = (
      SELECT id FROM "WebhookEvent"
      WHERE (status IN ('RECEIVED', 'RETRY') AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= ${now}))
         OR (status = 'PROCESSING' AND "nextAttemptAt" <= ${now})
      ORDER BY "receivedAt" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, "stripeEventId", type, "objectId", attempts`;
  return rows[0] ?? null;
}

async function fail(event: ClaimedEvent, error: unknown, now: Date): Promise<"RETRY" | "DEAD"> {
  const lastError = sanitiseError(error);
  if (event.attempts >= MAX_ATTEMPTS) {
    await prisma.$transaction(async (tx) => {
      await tx.webhookEvent.update({ where: { id: event.id }, data: { status: "DEAD", lastError, nextAttemptAt: null } });
      await write(tx, {
        actorType: "job",
        action: "webhook_dead_lettered",
        resourceType: "webhook_event",
        resourceId: event.id,
        result: "failure",
        metadata: { eventId: event.stripeEventId, errorCode: lastError, attempt: event.attempts },
      });
    });
    return "DEAD";
  }
  const delayMin = BACKOFF_MINUTES[Math.min(event.attempts, BACKOFF_MINUTES.length) - 1]!;
  await prisma.webhookEvent.update({
    where: { id: event.id },
    data: { status: "RETRY", lastError, nextAttemptAt: new Date(now.getTime() + delayMin * 60_000) },
  });
  return "RETRY";
}

export type ProcessSummary = { processed: number; retried: number; dead: number; ignored: number };

/** Drain due events once (CLI `npm run worker:webhooks`, the in-app poller, and tests). */
export async function processOnce(opts: { maxEvents?: number; now?: () => Date } = {}): Promise<ProcessSummary> {
  const clock = opts.now ?? (() => new Date());
  const summary: ProcessSummary = { processed: 0, retried: 0, dead: 0, ignored: 0 };
  const log = getLogger();
  for (let i = 0; i < (opts.maxEvents ?? 100); i++) {
    const now = clock();
    const event = await claimNext(now);
    if (!event) break;
    const handler = HANDLERS.get(event.type);
    if (!handler) {
      await prisma.webhookEvent.update({ where: { id: event.id }, data: { status: "IGNORED", nextAttemptAt: null } });
      summary.ignored += 1;
      continue;
    }
    const started = Date.now();
    try {
      await handler(event, now);
      summary.processed += 1;
      log.info({ type: "webhook_process", eventId: event.stripeEventId, eventType: event.type, outcome: "processed", attempt: event.attempts, latencyMs: Date.now() - started }, "webhook processed");
    } catch (error) {
      const outcome = await fail(event, error, now);
      if (outcome === "DEAD") summary.dead += 1;
      else summary.retried += 1;
      log.warn({ type: "webhook_process", eventId: event.stripeEventId, eventType: event.type, outcome, attempt: event.attempts, errClass: sanitiseError(error) }, "webhook processing failed");
    }
  }
  return summary;
}
