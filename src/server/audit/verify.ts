import "server-only";

import type { PrismaClient } from "@prisma/client";
import {
  AUDIT_GENESIS_HASH,
  computeAuditHash,
  type AuditCanonicalFields,
} from "@/server/audit/canonical";

export type AuditVerifyResult = {
  ok: boolean;
  /** Number of events checked. */
  checked: number;
  /** Last verified event id, or null if the log is empty. */
  verifiedUpTo: string | null;
  at: string | null;
  /** First broken event id when ok=false. */
  brokenId?: string;
  reason?: "prev_hash_mismatch" | "hash_mismatch";
};

type Row = {
  id: string;
  at: Date;
  actorType: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  accountId: string | null;
  result: string;
  metadata: unknown;
  ip: string | null;
  requestId: string | null;
  prevHash: string;
  hash: string;
};

function toFields(row: Row): AuditCanonicalFields {
  return {
    id: row.id,
    at: row.at.toISOString(),
    actorType: row.actorType,
    actorId: row.actorId,
    actorRole: row.actorRole,
    action: row.action,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    accountId: row.accountId,
    result: row.result,
    metadata: (row.metadata ?? {}) as Record<string, unknown>,
    ip: row.ip,
    requestId: row.requestId,
    prevHash: row.prevHash,
  };
}

/**
 * Walk the hash chain from genesis (`npm run audit:verify`, FT-25). Any edited, deleted or
 * re-ordered row breaks the chain at the first affected event.
 */
export async function verifyAuditChain(
  db: Pick<PrismaClient, "auditEvent">,
): Promise<AuditVerifyResult> {
  const events = (await db.auditEvent.findMany({
    orderBy: [{ at: "asc" }, { id: "asc" }],
  })) as Row[];

  let prevHash = AUDIT_GENESIS_HASH;
  let lastId: string | null = null;
  let lastAt: string | null = null;
  let checked = 0;

  for (const row of events) {
    if (row.prevHash !== prevHash) {
      return { ok: false, checked, verifiedUpTo: lastId, at: lastAt, brokenId: row.id, reason: "prev_hash_mismatch" };
    }
    if (computeAuditHash(prevHash, toFields(row)) !== row.hash) {
      return { ok: false, checked, verifiedUpTo: lastId, at: lastAt, brokenId: row.id, reason: "hash_mismatch" };
    }
    prevHash = row.hash;
    lastId = row.id;
    lastAt = row.at.toISOString();
    checked += 1;
  }

  return { ok: true, checked, verifiedUpTo: lastId, at: lastAt };
}
