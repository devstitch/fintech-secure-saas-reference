import "server-only";

import type { Entitlement } from "@prisma/client";

/** Entitlements that include paid features (docs/fintech/05 §1). */
const PAID: ReadonlySet<Entitlement> = new Set<Entitlement>(["ACTIVE", "GRACE", "CANCELS_AT_PERIOD_END"]);

/**
 * The ONE server-side paid-feature check (FJ9 build step 5). An unexpired admin override
 * (A12) wins over the computed state. Never derived from anything the browser says (P4).
 * CANCELS_AT_PERIOD_END keeps access until currentPeriodEnd; the webhook then moves it to CANCELLED.
 */
export function effectiveEntitlement(
  account: { entitlement: Entitlement; overrideState: Entitlement | null; overrideExpiresAt: Date | null },
  now = new Date(),
): Entitlement {
  if (account.overrideState && account.overrideExpiresAt && account.overrideExpiresAt > now) {
    return account.overrideState;
  }
  return account.entitlement;
}

export function hasPaidAccess(
  account: { entitlement: Entitlement; overrideState: Entitlement | null; overrideExpiresAt: Date | null },
  now = new Date(),
): boolean {
  return PAID.has(effectiveEntitlement(account, now));
}
