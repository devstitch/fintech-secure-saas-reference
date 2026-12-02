import "server-only";

import { write } from "@/server/audit/audit";
import { applyStripeSubscription, lockAccountById } from "@/server/billing/apply-subscription";
import { prisma } from "@/server/db/prisma";
import { getLogger } from "@/server/logging";
import { getStripe } from "@/server/payments/stripe-client";

/**
 * Grace job (docs/fintech/05 §5, FJ9): accounts in GRACE whose graceUntil has passed.
 * Re-checks Stripe first: if the subscription recovered, apply that; otherwise SUSPEND.
 * Audited as the "job" actor. Safe to run repeatedly (only due GRACE accounts are touched).
 */
export async function runGraceJob(
  now = new Date(),
): Promise<{ checked: number; suspended: number; recovered: number; errors: number }> {
  const due = await prisma.account.findMany({
    where: { entitlement: "GRACE", graceUntil: { lte: now } },
    select: {
      id: true,
      subscriptions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { stripeSubscriptionId: true },
      },
    },
  });
  let suspended = 0;
  let recovered = 0;
  let errors = 0;
  for (const a of due) {
    // One account that cannot be checked must not stop the job for everyone else.
    try {
      const subId = a.subscriptions[0]?.stripeSubscriptionId;
      const fetchedAt = new Date();
      const sub = subId ? await getStripe().subscriptions.retrieve(subId) : null;
      await prisma.$transaction(async (tx) => {
        const account = await lockAccountById(tx, a.id);
        if (account.entitlement !== "GRACE" || !account.graceUntil || account.graceUntil > now)
          return; // changed meanwhile
        if (sub && (sub.status === "active" || sub.status === "trialing")) {
          await applyStripeSubscription(tx, sub, fetchedAt, {
            inboxEventId: "",
            stripeEventId: "job:grace",
            now,
          });
          recovered += 1;
          return;
        }
        await tx.account.update({
          where: { id: account.id },
          data: { entitlement: "SUSPENDED", version: { increment: 1 } },
        });
        await write(tx, {
          actorType: "job",
          action: "entitlement_changed",
          resourceType: "account",
          resourceId: account.id,
          accountId: account.id,
          result: "success",
          metadata: {
            previousState: "GRACE",
            newState: "SUSPENDED",
            reasonCode: "grace_expired",
            stripeObjectId: subId ?? null,
          },
        });
        suspended += 1;
      });
    } catch (error) {
      errors += 1;
      getLogger().warn(
        {
          type: "job",
          job: "grace",
          accountId: a.id,
          errClass: error instanceof Error ? error.name : "Error",
        },
        "grace job could not check account",
      );
    }
  }
  getLogger().info(
    { type: "job", job: "grace", checked: due.length, suspended, recovered, errors },
    "grace job",
  );
  return { checked: due.length, suspended, recovered, errors };
}
