import "server-only";

import { randomUUID } from "node:crypto";
import { getEnv } from "@/server/config/env";

/**
 * KYC provider adapter (FJ14, docs/fintech/10). The provider hosts the identity flow, so
 * documents and selfies never reach our servers; we keep reference, status and reason codes.
 * Only the mock exists in this repo — a real provider needs a vendor review first.
 */
export type KycOutcome = "pass" | "fail" | "review";
export interface KycProvider {
  startVerification(input: { accountId: string }): Promise<{ providerRef: string; hostedUrl: string }>;
  /** Current result for a reference (the webhook handler re-fetches, never trusts the payload). */
  getResult(input: { providerRef: string; ownerEmail: string }): Promise<{ outcome: KycOutcome | "pending"; reasonCodes: string[] }>;
}

/**
 * Deterministic mock: the outcome depends on the synthetic email's local part —
 * "+kycfail" → fail (document_unreadable), "+kycreview" → review (possible_sanctions_match),
 * anything else → pass.
 */
export const mockKycProvider: KycProvider = {
  async startVerification() {
    const providerRef = `kyc_mock_${randomUUID()}`;
    return { providerRef, hostedUrl: `${getEnv().APP_ORIGIN}/kyc/mock?ref=${encodeURIComponent(providerRef)}` };
  },
  async getResult({ ownerEmail }) {
    const local = ownerEmail.split("@")[0] ?? "";
    if (local.endsWith("+kycfail")) return { outcome: "fail", reasonCodes: ["document_unreadable"] };
    if (local.endsWith("+kycreview")) return { outcome: "review", reasonCodes: ["possible_sanctions_match"] };
    return { outcome: "pass", reasonCodes: [] };
  },
};

export function getKycProvider(): KycProvider {
  // KYC_ADAPTER is validated to "mock" by env.ts; other adapters arrive with a vendor review.
  return getEnv().KYC_ADAPTER === "mock" ? mockKycProvider : mockKycProvider;
}
