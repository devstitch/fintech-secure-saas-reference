import { z } from "zod";

/** Reject null bytes and C0 control characters (except tab/LF/CR not allowed either for safety). */
export function noControlChars(value: string, ctx: z.RefinementCtx): void {
  if (/[\u0000-\u001F\u007F]/.test(value)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "control_characters" });
  }
}

export const trimmed = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .superRefine(noControlChars);

export const IdParam = z.object({ id: z.string().uuid() }).strict();
export type IdParamInput = z.infer<typeof IdParam>;

export const Pagination = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    // docs/fintech/14: list pages are capped at 100.
    size: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export type PaginationInput = z.infer<typeof Pagination>;

export const RoleEnum = z.enum(["CUSTOMER", "SUPPORT", "FINANCE", "ADMIN"]);
