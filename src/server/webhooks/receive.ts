import "server-only";

import { write } from "@/server/audit/audit";
import { getEnv } from "@/server/config/env";
import { prisma } from "@/server/db/prisma";
import { InvalidSignatureError } from "@/server/http/errors";
import { getLogger } from "@/server/logging";
import { recordStripeEvent, type InboxResult } from "./inbox";
import { scheduleProcessing } from "./scheduler";
import { verifyStripeEvent, WebhookVerificationError } from "./verify";

/**
 * Receive one Stripe webhook (FJ7, docs/fintech/06, P5/P6). Order is the control:
 *   1. verify the signature on the RAW body  2. livemode guard  3. inbox insert (unique evt_ id).
 * Processing happens later in the worker (FJ8). Logs: event id, type, outcome, latency only (W14).
 */
export async function receiveStripeWebhook(
  rawBody: string,
  signatureHeader: string | null,
  meta: { requestId: string; ip: string | null },
): Promise<InboxResult & { eventId: string }> {
  const started = Date.now();
  const log = getLogger();
  let event;
  try {
    event = verifyStripeEvent(rawBody, signatureHeader);
  } catch (error) {
    const reasonCode = error instanceof WebhookVerificationError ? error.reason : "bad_signature";
    // W2: refuse, never process, never log the payload or the header value.
    await prisma.$transaction(async (tx) => {
      await write(tx, {
        actorType: "system",
        action: "webhook_signature_invalid",
        resourceType: "webhook",
        result: "denied",
        metadata: { reasonCode },
        ip: meta.ip,
        requestId: meta.requestId,
      });
    });
    log.warn({ type: "security", event: "webhook_signature_invalid", reasonCode, requestId: meta.requestId }, "webhook rejected");
    throw new InvalidSignatureError();
  }

  // W15 / FT-12: live events only in production, test events never in production.
  if (event.livemode !== (getEnv().NODE_ENV === "production")) {
    log.warn({ type: "security", event: "webhook_mode_refused", eventId: event.id, livemode: event.livemode, requestId: meta.requestId }, "webhook rejected");
    throw new InvalidSignatureError();
  }

  const result = await recordStripeEvent(event);
  if (result.outcome === "recorded") await scheduleProcessing();
  log.info({ type: "webhook", eventId: event.id, eventType: event.type, outcome: result.outcome, latencyMs: Date.now() - started, requestId: meta.requestId }, "webhook recorded");
  return { ...result, eventId: event.id };
}
