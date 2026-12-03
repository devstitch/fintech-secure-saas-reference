import "server-only";

import { mapSubscriptionStatus } from "@/server/billing/subscription-state";
import { prisma } from "@/server/db/prisma";
import { getLogger } from "@/server/logging";
import { getStripe } from "@/server/payments/stripe-client";

/**
 * Daily reconciliation (FJ13 build step 6, ADR-003, docs/fintech/09 §4): for every account linked
 * to Stripe, compare our stored entitlement with what Stripe's CURRENT subscription implies.
 * Mismatches are recorded for Finance (account id, expected, actual) and logged — never fixed
 * silently. Fixes go through the same audited handlers (e.g. admin recovery/replay).
 * Manual overrides are respected: an account with an active override is not reported.
 */
export async function runReconciliation(
  now = new Date(),
): Promise<{ checked: number; mismatches: number; errors: number }> {
  const accounts = await prisma.account.findMany({
    where: { stripeCustomerId: { not: null } },
    select: {
      id: true,
      entitlement: true,
      graceUntil: true,
      overrideState: true,
      overrideExpiresAt: true,
      subscriptions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { stripeSubscriptionId: true },
      },
    },
  });
  let mismatches = 0;
  let errors = 0;
  for (const a of accounts) {
    try {
      if (a.overrideState && a.overrideExpiresAt && a.overrideExpiresAt > now) continue;
      const subId = a.subscriptions[0]?.stripeSubscriptionId ?? null;
      let expected: string = "NONE";
      if (subId) {
        const sub = await getStripe().subscriptions.retrieve(subId);
        expected = mapSubscriptionStatus({
          status: sub.status,
          cancelAtPeriodEnd: sub.cancel_at_period_end,
          graceUntil: a.graceUntil,
          now,
        });
      } else if (a.entitlement === "PENDING_ACTIVATION") {
        expected = "PENDING_ACTIVATION"; // checkout started, nothing to compare yet
      }
      if (expected !== a.entitlement) {
        await prisma.reconciliationMismatch.create({
          data: {
            runAt: now,
            accountId: a.id,
            stripeSubscriptionId: subId,
            expected,
            actual: a.entitlement,
          },
        });
        mismatches += 1;
      }
    } catch (error) {
      // One unreadable subscription must not stop the run; it is counted and logged (class only).
      errors += 1;
      getLogger().warn(
        {
          type: "job",
          job: "reconciliation",
          accountId: a.id,
          errClass: error instanceof Error ? error.name : "Error",
        },
        "reconciliation could not check account",
      );
    }
  }
  getLogger().info(
    { type: "job", job: "reconciliation", checked: accounts.length, mismatches, errors },
    "reconciliation run",
  );
  return { checked: accounts.length, mismatches, errors };
}
