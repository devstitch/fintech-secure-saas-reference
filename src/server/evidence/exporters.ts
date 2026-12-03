import "server-only";

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { verifyAuditChain } from "@/server/audit/verify";
import { prisma } from "@/server/db/prisma";
import { ACCESS_MATRIX, ROLES, STEP_UP_ACTIONS } from "@/server/policy";

/**
 * SOC 2-style evidence exporters (FJ14, ADR-005, docs/fintech/12). Each returns plain data with no
 * card data and no billing addresses (FJ14-T2). Exports are written OUTSIDE the repository's
 * tracked files (evidence-exports/ is git-ignored) for the client's evidence store.
 */

/** C-01/C-06: who may do what — generated from the policy code itself, never hand-written (FJ14-T1). */
export function roleMatrix() {
  return Object.entries(ACCESS_MATRIX).map(([action, row]) => {
    const grants = new Map(Object.entries(row));
    return {
      action,
      stepUp: STEP_UP_ACTIONS.has(action as never),
      ...Object.fromEntries(ROLES.map((role) => [role, grants.has(role) ? String(grants.get(role)) : "-"])),
    };
  });
}

/** C-01/C-02: staff accounts with role, status and MFA for the quarterly access review. */
export async function accessReview() {
  const staff = await prisma.user.findMany({
    where: { role: { in: ["SUPPORT", "FINANCE", "ADMIN"] } },
    orderBy: [{ role: "asc" }, { email: "asc" }],
    select: { id: true, email: true, role: true, isActive: true, mfaEnabledAt: true, lastLoginAt: true, createdAt: true },
  });
  const customers = await prisma.user.count({ where: { role: "CUSTOMER" } });
  return {
    generatedAt: new Date().toISOString(),
    customerCount: customers,
    staff: staff.map((u) => ({
      userId: u.id,
      email: u.email,
      role: u.role,
      active: u.isActive,
      mfaEnabled: Boolean(u.mfaEnabledAt),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      createdAt: u.createdAt.toISOString(),
    })),
  };
}

/** C-07: payment events processed exactly once — inbox counts by status. */
export async function webhookMetrics(since: Date) {
  const groups = await prisma.webhookEvent.groupBy({ by: ["status"], where: { receivedAt: { gte: since } }, _count: { _all: true } });
  return { since: since.toISOString(), byStatus: Object.fromEntries(groups.map((g) => [g.status, g._count._all])) };
}

/** C-08: audit trail integrity. */
export async function auditChainStatus() {
  const result = await verifyAuditChain(prisma);
  return { ok: result.ok, checked: result.checked, verifiedUpTo: result.verifiedUpTo, brokenId: result.brokenId ?? null };
}

/** C-09/C-10: latest reconciliation findings (counts + account ids; no amounts, no card data). */
export async function reconciliationSummary() {
  const last = await prisma.reconciliationMismatch.findFirst({ orderBy: { runAt: "desc" }, select: { runAt: true } });
  if (!last) return { lastRunWithFindings: null, mismatches: [] };
  const rows = await prisma.reconciliationMismatch.findMany({ where: { runAt: last.runAt }, select: { accountId: true, expected: true, actual: true } });
  return { lastRunWithFindings: last.runAt.toISOString(), mismatches: rows };
}

/** Write every exporter to <dir>/<YYYY-MM-DD>/*.json. Returns the written file paths. */
export async function collectEvidence(baseDir: string, now = new Date()): Promise<string[]> {
  const dir = path.join(baseDir, now.toISOString().slice(0, 10));
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- operator-chosen export folder + date
  await mkdir(dir, { recursive: true });
  const exports: Record<string, unknown> = {
    "role-matrix.json": roleMatrix(),
    "access-review.json": await accessReview(),
    "webhook-metrics.json": await webhookMetrics(new Date(now.getTime() - 30 * 86_400_000)),
    "audit-chain.json": await auditChainStatus(),
    "reconciliation.json": await reconciliationSummary(),
    "ci-security-runs.json": { status: "not_collected", note: "CI run evidence is exported from GitHub Actions (docs/evidence/register.md C-04)." },
  };
  const written: string[] = [];
  for (const [name, data] of Object.entries(exports)) {
    const file = path.join(dir, name);
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed file names under the export folder
    await writeFile(file, JSON.stringify(data, null, 2) + "\n", "utf8");
    written.push(file);
  }
  return written;
}
