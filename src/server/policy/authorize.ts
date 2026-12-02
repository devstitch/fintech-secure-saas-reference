import "server-only";

import { deny } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import { ForbiddenError, NotFoundError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { findAccountViewById, findAccountViewByOwner, type AccountView } from "@/server/repos/accounts.repo";
import { can, canAny } from "./fintech";
import type { Action, PolicyCtx, PolicyResource } from "./types";

export type RequestMeta = { requestId: string; ip?: string | null };

/** Write access_denied (own transaction) — every refusal is audited (FT-17, FT-23). */
async function auditDenial(
  user: SessionUser,
  action: Action,
  target: { resourceType: string; resourceId?: string | null; accountId?: string | null },
  meta: RequestMeta,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await deny(tx, user, target, {
      requestId: meta.requestId,
      ip: meta.ip ?? null,
      metadata: { attemptedAction: action },
    });
  });
}

/** Role/resource check; refusal is audited and becomes a generic 403. */
export async function assertCan(
  user: SessionUser,
  action: Action,
  target: { resourceType: string; resourceId?: string | null; accountId?: string | null },
  meta: RequestMeta,
  resource?: PolicyResource,
  ctx?: PolicyCtx,
): Promise<void> {
  if (resource === undefined && ctx === undefined ? canAny(user, action) : can(user, action, resource, ctx)) return;
  await auditDenial(user, action, target, meta);
  throw new ForbiddenError();
}

/**
 * The caller's own account (customers). There is no way to ask for another account: the
 * query is scoped by the session user (F07 §3.1). Non-customers → 403; no account → 404.
 */
export async function loadOwnAccount(user: SessionUser, action: Action, meta: RequestMeta): Promise<AccountView> {
  if (user.role !== "CUSTOMER") {
    await auditDenial(user, action, { resourceType: "account" }, meta);
    throw new ForbiddenError();
  }
  const account = await findAccountViewByOwner(user.id);
  if (!account || !can(user, action, { ownerUserId: account.ownerUserId })) {
    await auditDenial(user, action, { resourceType: "account", accountId: account?.id ?? null }, meta);
    throw new NotFoundError();
  }
  return account;
}

/**
 * An account for a staff action. Role not allowed → 403; unknown account → 404. Both audited.
 * Customers never reach accounts by id: they get 404 here (FT-17: not even existence leaks).
 */
export async function loadAccountForStaff(
  user: SessionUser,
  accountId: string,
  action: Action,
  meta: RequestMeta,
): Promise<AccountView> {
  if (user.role === "CUSTOMER") {
    await auditDenial(user, action, { resourceType: "account", resourceId: accountId }, meta);
    throw new NotFoundError();
  }
  if (!canAny(user, action)) {
    await auditDenial(user, action, { resourceType: "account", resourceId: accountId }, meta);
    throw new ForbiddenError();
  }
  const account = await findAccountViewById(accountId);
  if (!account) {
    await auditDenial(user, action, { resourceType: "account", resourceId: accountId }, meta);
    throw new NotFoundError();
  }
  return account;
}
