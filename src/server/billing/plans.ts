import "server-only";

import { prisma } from "@/server/db/prisma";

/** Marketing copy per plan code (display only; prices always come from the Plan table). */
const PLAN_FEATURES = new Map<string, string[]>([
  [
    "starter",
    [
      "Stripe-hosted Checkout and Portal",
      "Webhook entitlement state machine",
      "Synthetic @example.test seat",
    ],
  ],
  [
    "pro",
    [
      "Everything in Starter",
      "SUPPORT, FINANCE and ADMIN roles",
      "Immutable financial audit log",
    ],
  ],
]);

/** GET /api/plans — public catalogue: code, name, features, display price (docs/fintech/14). */
export async function listPublicPlans() {
  const plans = await prisma.plan.findMany({ where: { active: true }, orderBy: { amountCents: "asc" } });
  return plans.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    features: PLAN_FEATURES.get(p.code) ?? [],
    amountCents: p.amountCents,
    currency: p.currency,
    interval: p.interval,
    // Plans not yet synced to Stripe cannot be bought (checkout refuses them).
    available: p.stripePriceId !== null,
  }));
}
