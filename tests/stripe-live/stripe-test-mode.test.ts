import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetEnvCache } from "@/server/config/env";
import { syncPlans, type PlanRow } from "@/server/payments/plan-sync";
import { getStripe, resetStripeClientForTests } from "@/server/payments/stripe-client";

/**
 * Real Stripe TEST-MODE smoke checks (opt-in: `npm run test:stripe`). Skipped unless
 * STRIPE_LIVE_TESTS=1 and STRIPE_TEST_MODE_KEY holds a restricted TEST key (rk_test_…) from your
 * own .env — never a live key, never pasted in chat. Creates objects in the test account only.
 */
const key = process.env.STRIPE_TEST_MODE_KEY ?? "";
const enabled = process.env.STRIPE_LIVE_TESTS === "1" && /^(rk|sk)_test_/.test(key);

describe.skipIf(!enabled)("Stripe test mode (real API)", () => {
  beforeAll(() => {
    process.env.STRIPE_SECRET_KEY = key;
    process.env.STRIPE_MODE = "test";
    resetEnvCache();
    resetStripeClientForTests();
  });
  afterAll(() => {
    resetStripeClientForTests();
    resetEnvCache();
  });

  it("STRIPE-T1 plan sync against real test mode is idempotent (second run: no writes)", async () => {
    const rows: PlanRow[] = [
      { id: "00000000-0000-4000-8000-00000000f15a", code: "smoke_starter", name: "Smoke Starter", stripePriceId: null, amountCents: 1900, currency: "usd", interval: "month", active: true },
    ];
    const db = {
      plan: {
        findMany: async () => rows,
        update: async ({ where, data }: { where: { id: string }; data: { stripePriceId: string } }) => {
          rows.find((r) => r.id === where.id)!.stripePriceId = data.stripePriceId;
          return rows[0];
        },
      },
    };
    await syncPlans({ stripe: getStripe(), db, stripeMode: "test" });
    const second = await syncPlans({ stripe: getStripe(), db, stripeMode: "test" });
    expect(second[0]!.actions).toEqual([]);
    expect(rows[0]!.stripePriceId).toMatch(/^price_/);
  }, 60_000);
});
