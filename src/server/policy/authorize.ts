import "server-only";

import { deny } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import { ForbiddenError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { can } from "./can";
import type { Action } from "./types";

/**
 * Role-level check. A denial is written as access_denied before the 403, so every refusal is
 * audited (FT-17, FT-23). Resource-scoped checks (own account → 404) arrive in FJ4.
 */
export async function assertCan(
  user: SessionUser,
  action: Action,
  target: { resourceType: string; resourceId?: string | null },
  meta: { requestId: string; ip?: string | null },
): Promise<void> {
  if (can(user, action)) return;
  await prisma.$transaction(async (tx) => {
    await deny(
      tx,
      user,
      { resourceType: target.resourceType, resourceId: target.resourceId ?? null },
      { requestId: meta.requestId, ip: meta.ip ?? null },
    );
  });
  throw new ForbiddenError();
}
