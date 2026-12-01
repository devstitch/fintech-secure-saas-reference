import { z } from "zod";
import { trimmed } from "./common";

export const MfaCode = z
  .object({
    code: trimmed(6, 64),
  })
  .strict();
export type MfaCodeInput = z.infer<typeof MfaCode>;

export const StepUp = z
  .object({
    password: z.string().min(1).max(200),
    code: trimmed(6, 64),
  })
  .strict();
export type StepUpInput = z.infer<typeof StepUp>;
