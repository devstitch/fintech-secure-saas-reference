import "server-only";

import Stripe from "stripe";
import { getEnv } from "@/server/config/env";

/**
 * The ONLY module that imports the Stripe SDK (CLAUDE.md hard rule 2, P2). ESLint forbids
 * importing "stripe" anywhere else (FJ2-T4). Server-only: the secret key never reaches the client.
 *
 * - API version pinned (decision A14) so request/response shapes and test fixtures stay stable.
 *   Bumping it is a reviewed change: update this constant and re-run the webhook/billing suites.
 * - Every write call must still pass an explicit idempotency key derived from our own IDs (P9).
 *   maxNetworkRetries only re-sends a request after a network failure; the SDK reuses the same
 *   idempotency key on those retries, so a retried write cannot apply twice.
 * - telemetry=false: do not send request latency metadata to Stripe (data minimisation).
 */
export const STRIPE_API_VERSION = "2026-11-18.endive" as const;

export const STRIPE_CLIENT_CONFIG = {
  apiVersion: STRIPE_API_VERSION,
  /** ms. Webhook processing and Checkout creation must not hang a request or the worker. */
  timeout: 10_000,
  maxNetworkRetries: 2,
  telemetry: false,
  appInfo: { name: "fintech-secure-saas-reference", version: "0.1.0" },
  typescript: true,
} as const satisfies Stripe.StripeConfig;

let client: Stripe | undefined;

/** Lazily created singleton using the validated server config. */
export function getStripe(): Stripe {
  if (!client) {
    client = new Stripe(getEnv().STRIPE_SECRET_KEY, STRIPE_CLIENT_CONFIG);
  }
  return client;
}

/**
 * Test-only: build a client whose HTTP layer is the given fetch function, so unit tests never
 * call the real Stripe API (docs/fintech/09 §2, CI row). Tests cannot import "stripe" themselves.
 */
export function createStripeClientForTests(fetchFn: typeof fetch): Stripe {
  return new Stripe(getEnv().STRIPE_SECRET_KEY, {
    ...STRIPE_CLIENT_CONFIG,
    maxNetworkRetries: 0,
    httpClient: Stripe.createFetchHttpClient(fetchFn),
  });
}

/** Test-only: drop the cached client (e.g. after changing env in a test). */
export function resetStripeClientForTests(): void {
  client = undefined;
}

/** Test-only: make getStripe() return the given client (e.g. one built on a fake Stripe). */
export function setStripeClientForTests(next: Stripe): void {
  client = next;
}

/**
 * Test-only: a valid Stripe-Signature header for `payload`, made with the SDK's own helper
 * (docs/fintech/06 §5). Tests cannot import "stripe" themselves (FJ2-T4).
 */
export function signWebhookPayloadForTests(payload: string, secret: string, timestamp?: number): string {
  return Stripe.webhooks.generateTestHeaderString({ payload, secret, timestamp });
}

export type { Stripe };
