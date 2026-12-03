import "server-only";

import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { prisma } from "@/server/db/prisma";
import { verifyAuditChain } from "@/server/audit/verify";
import { auditExplorer } from "@/server/services/ops.service";
import type { AuditQueryInput } from "@/shared/schemas";
import type { AuditChainStatus, AuditEventRow } from "@/shared/audit";

export async function getAuditPageData(query: AuditQueryInput): Promise<{
  role: "ADMIN" | "FINANCE";
  events: AuditEventRow[];
  chain: AuditChainStatus;
}> {
  const user = await getSessionUser();
  requireRole(user, ["ADMIN", "FINANCE"]);
  if (user.role !== "ADMIN" && user.role !== "FINANCE") {
    // requireRole already narrows; satisfy TS.
    throw new Error("unreachable");
  }

  const events = await auditExplorer(user, query);
  const chain = await verifyAuditChain(prisma);

  return {
    role: user.role,
    events: events.map((e) => ({
      id: e.id,
      at: e.at,
      actorType: e.actorType,
      actorId: e.actorId,
      actorRole: e.actorRole,
      action: e.action,
      resourceType: e.resourceType,
      resourceId: e.resourceId,
      accountId: e.accountId,
      result: e.result,
      metadata: (e.metadata as Record<string, unknown> | null) ?? null,
      requestId: e.requestId,
    })),
    chain: {
      ok: chain.ok,
      checked: chain.checked,
      verifiedUpTo: chain.verifiedUpTo,
      at: chain.at,
    },
  };
}
