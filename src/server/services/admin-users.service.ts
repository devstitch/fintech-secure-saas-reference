import "server-only";

import { write } from "@/server/audit/audit";
import { invalidateAllSessions } from "@/server/auth/session";
import { prisma } from "@/server/db/prisma";
import { NotFoundError, ValidationFailedError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { assertCan, type RequestMeta } from "@/server/policy";
import type { UpdateUserInput } from "@/shared/schemas";

/**
 * Users & roles (docs/fintech/14 admin rows, F07 §3 rules 3–5, FJ5). ADMIN only, step-up
 * (route action user:manage), never yourself. A role change or deactivation deletes every
 * session of that user in the same transaction, so the next request is 401 (FT-22).
 */
export async function listUsers(page: number, size: number) {
  const rows = await prisma.user.findMany({
    orderBy: [{ role: "asc" }, { email: "asc" }],
    skip: (page - 1) * size,
    take: size,
    select: { id: true, email: true, role: true, isActive: true, mfaEnabledAt: true, lastLoginAt: true },
  });
  return rows.map((u) => ({
    id: u.id,
    email: u.email,
    role: u.role,
    isActive: u.isActive,
    mfaEnabled: Boolean(u.mfaEnabledAt),
    lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
  }));
}

export async function updateUser(actor: SessionUser, targetUserId: string, input: UpdateUserInput, meta: RequestMeta) {
  await assertCan(actor, "user:manage", { resourceType: "user", resourceId: targetUserId }, meta, undefined, {
    targetUserId,
  });
  const target = await prisma.user.findUnique({ where: { id: targetUserId } });
  if (!target) throw new NotFoundError();

  // Customer logins are tied to a billing account: never turned into staff, or back.
  if (input.role !== undefined && input.role !== target.role && (input.role === "CUSTOMER" || target.role === "CUSTOMER")) {
    throw new ValidationFailedError([{ path: "role", issue: "customer_role_cannot_change" }]);
  }

  await prisma.$transaction(async (tx) => {
    const roleChanged = input.role !== undefined && input.role !== target.role;
    const activeChanged = input.isActive !== undefined && input.isActive !== target.isActive;
    if (!roleChanged && !activeChanged) return;

    await tx.user.update({
      where: { id: targetUserId },
      data: { ...(roleChanged ? { role: input.role } : {}), ...(activeChanged ? { isActive: input.isActive } : {}) },
    });
    // Removed or demoted users lose access immediately (F07 §3.5).
    await tx.session.deleteMany({ where: { userId: targetUserId } });

    const base = { actorId: actor.id, actorRole: actor.role, resourceType: "user", resourceId: targetUserId, result: "success" as const, ip: meta.ip ?? null, requestId: meta.requestId };
    if (roleChanged) {
      await write(tx, { ...base, action: "role_changed", metadata: { previousState: target.role, newState: input.role!, targetRole: input.role! } });
    }
    if (activeChanged) {
      await write(tx, { ...base, action: "user_deactivated", metadata: { previousState: target.isActive ? "active" : "inactive", newState: input.isActive ? "active" : "inactive" } });
    }
  });
  return { id: targetUserId };
}

/** Admin MFA reset: same policy (never yourself) before the platform reset. */
export async function adminResetMfa(actor: SessionUser, targetUserId: string, meta: RequestMeta) {
  await assertCan(actor, "user:manage", { resourceType: "user", resourceId: targetUserId }, meta, undefined, {
    targetUserId,
  });
  const { resetMfa } = await import("@/server/services/mfa.service");
  await resetMfa(actor, targetUserId, meta);
  await invalidateAllSessions(targetUserId);
}
