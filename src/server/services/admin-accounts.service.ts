import "server-only";

import type { Entitlement } from "@prisma/client";
import { write } from "@/server/audit/audit";
import { effectiveEntitlement } from "@/server/billing/entitlements";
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

  const expiresAt = new Date(input.expiresAt);
  const state = input.state as Entitlement;

  await prisma.$transaction(async (tx) => {
    // Read inside the transaction so the audited previous state is the one actually replaced.
    const before = await tx.account.findUnique({
      where: { id: accountId },
      select: { entitlement: true, overrideState: true, overrideExpiresAt: true },
    });
    if (!before) throw new NotFoundError();
    const previousState = effectiveEntitlement(before, new Date());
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
      metadata: { previousState, newState: state, expiresAt: expiresAt.toISOString() },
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
