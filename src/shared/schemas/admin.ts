import { z } from "zod";
import { RoleEnum } from "./common";

/** PATCH /api/admin/users/[id] — change a staff role and/or (de)activate. At least one field. */
export const UpdateUser = z
  .object({ role: RoleEnum.optional(), isActive: z.boolean().optional() })
  .strict()
  .refine((v) => v.role !== undefined || v.isActive !== undefined, { message: "nothing_to_change" });
export type UpdateUserInput = z.infer<typeof UpdateUser>;

/**
 * POST /api/admin/accounts/[id]/entitlement-override (docs/fintech/14 EntitlementOverride).
 * Reason ≥ 20 chars (FH8-T4); expiry at most 30 days ahead.
 */
export const EntitlementOverride = z
  .object({
    state: z.enum(["ACTIVE", "SUSPENDED"]),
    reason: z.string().trim().min(20).max(300),
    expiresAt: z.string().datetime(),
  })
  .strict()
  .refine((v) => new Date(v.expiresAt).getTime() > Date.now(), { message: "expiresAt_must_be_future" })
  .refine(
    (v) => new Date(v.expiresAt).getTime() - Date.now() <= 30 * 86_400_000,
    { message: "expiresAt_too_far" },
  );
export type EntitlementOverrideInput = z.infer<typeof EntitlementOverride>;
