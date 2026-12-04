import "server-only";

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { NotFoundError } from "@/server/http/errors";
import { IdParam } from "@/shared/schemas";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { prisma } from "@/server/db/prisma";
import { listUsers } from "@/server/services/admin-users.service";
import { adminAccountRef } from "@/server/services/staff.service";
import { webhookHistory } from "@/server/services/ops.service";
import type { WebhookHistoryQueryInput } from "@/shared/schemas";
import type { AdminAccountPage, AdminUserRow, AdminWebhookEvent } from "@/shared/types/admin";

function requestMeta(requestId: string) {
  return { requestId, ip: null as string | null };
}

export async function getAdminUsersPageData(page = 1, size = 50): Promise<{
  currentUserId: string;
  users: AdminUserRow[];
}> {
  const user = await getSessionUser();
  requireRole(user, ["ADMIN"]);
  const users = await listUsers(page, size);
  return { currentUserId: user.id, users };
}

export async function getAdminWebhooksPageData(
  query: WebhookHistoryQueryInput,
): Promise<{ events: AdminWebhookEvent[] }> {
  const user = await getSessionUser();
  requireRole(user, ["ADMIN"]);
  const events = await webhookHistory(user, query);
  return { events };
}

export async function getAdminAccountPageData(accountId: string): Promise<AdminAccountPage> {
  const user = await getSessionUser();
  requireRole(user, ["ADMIN"]);
  const hdrs = await headers();
  const requestId = hdrs.get("x-request-id") ?? crypto.randomUUID();

  if (!IdParam.safeParse({ id: accountId }).success) notFound();

  try {
    const ref = await adminAccountRef(user, accountId, requestMeta(requestId));
    const raw = await prisma.account.findUnique({
      where: { id: accountId },
      select: { overrideState: true, overrideExpiresAt: true },
    });
    return {
      accountId: ref.accountId,
      legalName: ref.legalName,
      email: ref.email,
      entitlement: ref.entitlement,
      kycStatus: ref.kycStatus,
      overrideState: raw?.overrideState ?? null,
      overrideExpiresAt: raw?.overrideExpiresAt?.toISOString() ?? null,
    };
  } catch (error) {
    // Unknown account → 404; anything else (DB down, bugs) must surface, not look like "not found".
    if (error instanceof NotFoundError) notFound();
    throw error;
  }
}
