import { z } from "zod";

/** POST /api/billing/checkout-session — the price is resolved server-side (P3, FT-14). */
export const CheckoutSessionReq = z.object({ planId: z.string().uuid() }).strict();
export type CheckoutSessionReqInput = z.infer<typeof CheckoutSessionReq>;

/**
 * Optional `Idempotency-Key` header on checkout: a client-generated nonce per "Subscribe" click,
 * so a double click returns the same Checkout Session (FJ6-T2). Must look like a UUID.
 */
export const ClientNonce = z.string().uuid();
