import "server-only";

import { getEnv } from "@/server/config/env";
import { getStripe, type Stripe } from "@/server/payments/stripe-client";

/** Signature tolerance in seconds (Stripe's default; replayed old requests are refused). */
export const WEBHOOK_TOLERANCE_SECONDS = 300;

export type VerifyFailure = "missing_header" | "bad_signature" | "timestamp_out_of_tolerance";

export class WebhookVerificationError extends Error {
  constructor(readonly reason: VerifyFailure) {
    super(`webhook verification failed: ${reason}`);
    this.name = "WebhookVerificationError";
  }
}

/**
 * W1: verify the Stripe-Signature header against the RAW, unmodified body with the SDK and the
 * endpoint secret — before anything else. During rotation (W13) the next secret is tried too.
 * Never logs or returns the payload or header.
 */
export function verifyStripeEvent(rawBody: string, signatureHeader: string | null): Stripe.Event {
  if (!signatureHeader) throw new WebhookVerificationError("missing_header");
  const env = getEnv();
  const secrets = [env.STRIPE_WEBHOOK_SECRET, env.STRIPE_WEBHOOK_SECRET_NEXT].filter((s): s is string => !!s);
  let reason: VerifyFailure = "bad_signature";
  for (const secret of secrets) {
    try {
      return getStripe().webhooks.constructEvent(rawBody, signatureHeader, secret, WEBHOOK_TOLERANCE_SECONDS);
    } catch (error) {
      if (error instanceof Error && /timestamp outside the tolerance/i.test(error.message)) {
        reason = "timestamp_out_of_tolerance";
      }
    }
  }
  throw new WebhookVerificationError(reason);
}
