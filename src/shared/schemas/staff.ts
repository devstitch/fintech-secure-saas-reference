import { z } from "zod";

/** POST /api/support/customers/search — exactly one of email / accountId (docs/fintech/14). */
export const CustomerSearch = z
  .object({
    email: z.string().trim().email().max(254).transform((v) => v.toLowerCase()).optional(),
    accountId: z.string().uuid().optional(),
  })
  .strict()
  .refine((v) => (v.email === undefined) !== (v.accountId === undefined), { message: "exactly_one_of_email_or_accountId" });
export type CustomerSearchInput = z.infer<typeof CustomerSearch>;

/** GET /api/finance/payments — filters + page size capped at 100 (docs/fintech/14). */
export const FinancePaymentsQuery = z
  .object({
    status: z.enum(["draft", "open", "paid", "uncollectible", "void"]).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    page: z.coerce.number().int().min(1).default(1),
    size: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();
export type FinancePaymentsQueryInput = z.infer<typeof FinancePaymentsQuery>;

/** POST /api/finance/exports/reconciliation — a bounded date window (max 366 days). */
export const ReconciliationReq = z
  .object({ from: z.string().datetime(), to: z.string().datetime() })
  .strict()
  .refine((v) => new Date(v.from) < new Date(v.to), { message: "from_must_be_before_to" })
  .refine((v) => new Date(v.to).getTime() - new Date(v.from).getTime() <= 366 * 86_400_000, { message: "window_too_large" });
export type ReconciliationReqInput = z.infer<typeof ReconciliationReq>;
