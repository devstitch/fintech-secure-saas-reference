import "server-only";

import { prisma } from "@/server/db/prisma";
import { verifyAuditChain, type AuditVerifyResult } from "@/server/audit/verify";

/**
 * Cached audit-chain status for the audit explorer page. A full walk is O(events), so page loads
 * reuse the last result for up to MAX_AGE_MS, and concurrent callers share one in-flight walk.
 * The daily `audit-verify` job (jobs/register.ts) refreshes it too. `npm run audit:verify` and
 * evidence exports still walk the chain themselves.
 */
export const AUDIT_CHAIN_STATUS_MAX_AGE_MS = 10 * 60_000;

let cached: { result: AuditVerifyResult; checkedAt: number } | null = null;
let inFlight: Promise<AuditVerifyResult> | null = null;

export async function refreshAuditChainStatus(): Promise<AuditVerifyResult> {
  inFlight ??= verifyAuditChain(prisma)
    .then((result) => {
      cached = { result, checkedAt: Date.now() };
      return result;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

export async function getAuditChainStatus(now = Date.now()): Promise<AuditVerifyResult> {
  if (cached && now - cached.checkedAt < AUDIT_CHAIN_STATUS_MAX_AGE_MS) return cached.result;
  return refreshAuditChainStatus();
}

/** Tests only. */
export function resetAuditChainStatusCache(): void {
  cached = null;
}
