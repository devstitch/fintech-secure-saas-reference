import { z } from "zod";
import { RoleEnum } from "./common";

/** PATCH /api/admin/users/[id] — change a staff role and/or (de)activate. At least one field. */
export const UpdateUser = z
  .object({ role: RoleEnum.optional(), isActive: z.boolean().optional() })
  .strict()
  .refine((v) => v.role !== undefined || v.isActive !== undefined, { message: "nothing_to_change" });
export type UpdateUserInput = z.infer<typeof UpdateUser>;
