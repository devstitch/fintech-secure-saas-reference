import { z } from "zod";

/** Refund reason codes (docs/fintech/14 RefundRequest). */
export const REFUND_REASONS = ["duplicate", "fraudulent", "requested_by_customer", "service_issue"] as const;

/**
 * POST /api/support/customers/[id]/refund-requests. A "payment" is an invoice (FJ0 decision A2).
 * The note is stored on the request only and never copied to audit (A7).
 */
export const RefundRequestBody = z
  .object({
    invoiceId: z.string().uuid(),
    amountCents: z.number().int().positive().max(100_000_000),
    reasonCode: z.enum(REFUND_REASONS),
    note: z.string().trim().max(300).optional(),
  })
  .strict();
export type RefundRequestBodyInput = z.infer<typeof RefundRequestBody>;

export const REFUND_REJECT_REASONS = ["not_eligible", "duplicate_request", "insufficient_evidence", "other"] as const;

/** POST /api/finance/refund-requests/[id]/reject. */
export const RefundRejectBody = z.object({ reasonCode: z.enum(REFUND_REJECT_REASONS) }).strict();
export type RefundRejectBodyInput = z.infer<typeof RefundRejectBody>;
