import { z } from "zod";

/** Manual KYC review reason codes (docs/fintech/10). Free text goes to decisionNote only, never audit. */
export const KYC_DECISION_REASONS = ["identity_confirmed", "documents_insufficient", "sanctions_cleared", "sanctions_confirmed", "other"] as const;

/** POST /api/admin/kyc/reviews/[id]/decision. */
export const KycDecision = z
  .object({ decision: z.enum(["APPROVED", "FAILED"]), reasonCode: z.enum(KYC_DECISION_REASONS), note: z.string().trim().max(300).optional() })
  .strict();
export type KycDecisionInput = z.infer<typeof KycDecision>;
