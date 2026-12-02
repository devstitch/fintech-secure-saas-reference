import { z } from "zod";

/** POST /api/billing/checkout-session — the price is resolved server-side (P3, FT-14). */
export const CheckoutSessionReq = z.object({ planId: z.string().uuid() }).strict();
export type CheckoutSessionReqInput = z.infer<typeof CheckoutSessionReq>;

/**
 * Optional `Idempotency-Key` header on checkout: a client-generated nonce per "Subscribe" click,
 * so a double click returns the same Checkout Session (FJ6-T2). Must look like a UUID.
 */
export const ClientNonce = z.string().uuid();

/** Cancellation reason codes (closed list; free text never reaches audit, A7). */
export const CANCEL_REASONS = ["too_expensive", "not_needed", "missing_features", "switching_provider", "customer_request", "other"] as const;

/** POST /api/billing/cancel and staff cancel routes (docs/fintech/14 CancelReq). */
export const CancelReq = z
  .object({ reasonCode: z.enum(CANCEL_REASONS), note: z.string().trim().max(300).optional() })
  .strict();
export type CancelReqInput = z.infer<typeof CancelReq>;
