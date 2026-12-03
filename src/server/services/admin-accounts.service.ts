import "server-only";

import type { Entitlement } from "@prisma/client";
import { write } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import { NotFoundError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import { assertCan, type RequestMeta } from "@/server/policy";
import type { EntitlementOverrideInput } from "@/shared/schemas";

/** Time-boxed manual entitlement override (docs/fintech/14, F07). Reason is deliberate input; not copied to audit (A7). */
export async function applyEntitlementOverride(
  actor: SessionUser,
  accountId: string,
  input: EntitlementOverrideInput,
  meta: RequestMeta,
) {
  await assertCan(actor, "entitlement:override", { resourceType: "account", resourceId: accountId, accountId }, meta);

  const account = await prisma.account.findUnique({ where: { id: accountId }, select: { id: true } });
  if (!account) throw new NotFoundError();

  const expiresAt = new Date(input.expiresAt);
  const state = input.state as Entitlement;

  await prisma.$transaction(async (tx) => {
    await tx.account.update({
      where: { id: accountId },
      data: { overrideState: state, overrideExpiresAt: expiresAt },
    });
    await write(tx, {
      actorId: actor.id,
      actorRole: actor.role,
      action: "entitlement_manual_override",
      resourceType: "account",
      resourceId: accountId,
      accountId,
      result: "success",
      metadata: { previousState: "none", newState: state, expiresAt: expiresAt.toISOString() },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });

  return {
    accountId,
    overrideState: state,
    overrideExpiresAt: expiresAt.toISOString(),
  };
}
