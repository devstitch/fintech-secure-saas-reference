import "server-only";

import type { Entitlement } from "@prisma/client";

/**
 * Stripe subscription status → our entitlement (docs/fintech/05 §2). ONE pure function with a test
 * for every row (FJ9-T1). Stripe is the billing engine; this decides access.
 *
 * | incomplete                         | PENDING_ACTIVATION                     |
 * | trialing                           | ACTIVE                                 |
 * | active (cancel_at_period_end=false)| ACTIVE                                 |
 * | active (cancel_at_period_end=true) | CANCELS_AT_PERIOD_END                  |
 * | past_due                           | GRACE until graceUntil, then SUSPENDED |
 * | unpaid, paused                     | SUSPENDED                              |
 * | canceled, incomplete_expired       | CANCELLED                              |
 * | anything unknown                   | NONE (no paid access — fail closed)    |
 */
export function mapSubscriptionStatus(input: {
  status: string;
  cancelAtPeriodEnd: boolean;
  graceUntil: Date | null;
  now: Date;
}): Entitlement {
  switch (input.status) {
    case "incomplete":
      return "PENDING_ACTIVATION";
    case "trialing":
      return "ACTIVE";
    case "active":
      return input.cancelAtPeriodEnd ? "CANCELS_AT_PERIOD_END" : "ACTIVE";
    case "past_due":
      return input.graceUntil && input.now > input.graceUntil ? "SUSPENDED" : "GRACE";
    case "unpaid":
    case "paused":
      return "SUSPENDED";
    case "canceled":
    case "incomplete_expired":
      return "CANCELLED";
    default:
      return "NONE";
  }
}

/**
 * graceUntil (FJ0 decision A11): set on the FIRST failure only, never extended by later failures,
 * cleared once the subscription is healthy again.
 */
export function nextGraceUntil(input: {
  entitlement: Entitlement;
  currentGraceUntil: Date | null;
  now: Date;
  graceDays: number;
}): Date | null {
  if (input.entitlement === "GRACE" || input.entitlement === "SUSPENDED") {
    return input.currentGraceUntil ?? new Date(input.now.getTime() + input.graceDays * 86_400_000);
  }
  return null;
}
