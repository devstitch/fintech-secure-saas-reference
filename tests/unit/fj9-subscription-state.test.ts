import { describe, expect, it } from "vitest";
import { mapSubscriptionStatus, nextGraceUntil } from "@/server/billing/subscription-state";
import { effectiveEntitlement, hasPaidAccess } from "@/server/billing/entitlements";

const now = new Date("2026-12-01T12:00:00Z");
const map = (status: string, cancelAtPeriodEnd = false, graceUntil: Date | null = null) =>
  mapSubscriptionStatus({ status, cancelAtPeriodEnd, graceUntil, now });

describe("FJ9 subscription state mapping (docs/fintech/05 §2)", () => {
  it("FJ9-T1 every row of the mapping table", () => {
    expect(map("incomplete")).toBe("PENDING_ACTIVATION");
    expect(map("trialing")).toBe("ACTIVE");
    expect(map("active", false)).toBe("ACTIVE");
    expect(map("active", true)).toBe("CANCELS_AT_PERIOD_END");
    expect(map("past_due", false, null)).toBe("GRACE");
    expect(map("past_due", false, new Date(now.getTime() + 1000))).toBe("GRACE");
    expect(map("past_due", false, new Date(now.getTime() - 1000))).toBe("SUSPENDED");
    expect(map("unpaid")).toBe("SUSPENDED");
    expect(map("paused")).toBe("SUSPENDED");
    expect(map("canceled")).toBe("CANCELLED");
    expect(map("incomplete_expired")).toBe("CANCELLED");
    expect(map("something_new_from_stripe")).toBe("NONE"); // fail closed
  });

  it("FJ9-T1b graceUntil is set on the first failure only, kept, and cleared when healthy (A11)", () => {
    const first = nextGraceUntil({ entitlement: "GRACE", currentGraceUntil: null, now, graceDays: 7 });
    expect(first?.toISOString()).toBe("2026-12-08T12:00:00.000Z");
    const later = nextGraceUntil({ entitlement: "GRACE", currentGraceUntil: first, now: new Date(now.getTime() + 86_400_000), graceDays: 7 });
    expect(later).toBe(first); // a second failure does not extend it
    expect(nextGraceUntil({ entitlement: "SUSPENDED", currentGraceUntil: first, now, graceDays: 7 })).toBe(first);
    expect(nextGraceUntil({ entitlement: "ACTIVE", currentGraceUntil: first, now, graceDays: 7 })).toBeNull();
  });

  it("FJ9-T5 paid features: allowed for ACTIVE/GRACE/CANCELS_AT_PERIOD_END only; override wins while unexpired", () => {
    const acct = (entitlement: Parameters<typeof hasPaidAccess>[0]["entitlement"], overrideState: typeof entitlement | null = null, overrideExpiresAt: Date | null = null) => ({ entitlement, overrideState, overrideExpiresAt });
    for (const e of ["ACTIVE", "GRACE", "CANCELS_AT_PERIOD_END"] as const) expect(hasPaidAccess(acct(e), now), e).toBe(true);
    for (const e of ["NONE", "PENDING_ACTIVATION", "SUSPENDED", "CANCELLED"] as const) expect(hasPaidAccess(acct(e), now), e).toBe(false);
    expect(hasPaidAccess(acct("SUSPENDED", "ACTIVE", new Date(now.getTime() + 60_000)), now)).toBe(true);
    expect(hasPaidAccess(acct("SUSPENDED", "ACTIVE", new Date(now.getTime() - 60_000)), now)).toBe(false);
    expect(effectiveEntitlement(acct("ACTIVE", "SUSPENDED", new Date(now.getTime() + 60_000)), now)).toBe("SUSPENDED");
  });
});
