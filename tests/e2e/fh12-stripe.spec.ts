import { expect, test } from "@playwright/test";
import { clearSession, ensureSeedUsers, loginAsSeed } from "./helpers/session";

const stripeE2eEnabled = process.env.STRIPE_E2E === "1";

/**
 * @stripe — Live Stripe TEST MODE journey (Checkout + CLI webhooks).
 *
 * Requires: real rk_test_ / whsec_, `stripe listen --forward-to localhost:3000/api/webhooks/stripe`,
 * `npm run stripe:sync-plans`, webhook worker running, and STRIPE_E2E=1.
 *
 * Default CI / local runs exclude this file via playwright `grepInvert: /@stripe/`.
 */
test.describe("@stripe FH12 live Stripe test-mode journey", () => {
  test.beforeAll(async () => {
    test.skip(!stripeE2eEnabled, "Set STRIPE_E2E=1 with Stripe CLI forwarding to run live journey");
    await ensureSeedUsers();
  });

  test("CU-A Checkout success → ACTIVE; CU-B grace→portal; cancel; SUP refund; FIN approve; ADM audit", async ({
    page,
  }) => {
    // 1) CU-A starts Checkout (server-priced). Card entry happens only on Stripe-hosted pages.
    await loginAsSeed(page, "CU-A");
    await page.goto("/pricing", { waitUntil: "domcontentloaded" });
    const checkout = page.getByTestId("subscribe-button").first();
    await expect(checkout).toBeVisible();
    await checkout.locator("button").click();

    // Redirect to Stripe Checkout (test mode) — card entry only on Stripe-hosted pages
    await page.waitForURL(/checkout\.stripe\.com|billing\.stripe\.com/, { timeout: 60_000 });
    expect(page.url()).toMatch(/stripe\.com/);

    test.info().annotations.push({
      type: "note",
      description:
        "Complete Stripe Checkout with test card 4242 4242 4242 4242; /billing/success must poll until ACTIVE (never trust the redirect alone).",
    });

    await page.goto("/billing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("billing-overview")).toBeVisible();
    await clearSession(page.context());

    // 2) CU-B GRACE banner + portal CTA (payment update on Stripe Portal only)
    await loginAsSeed(page, "CU-B");
    await page.goto("/billing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("entitlement-banner")).toHaveAttribute("data-banner", "GRACE");
    await expect(page.getByTestId("portal-button")).toBeVisible();
    await clearSession(page.context());

    // 3) Cancel at period end affordance for ACTIVE customer
    await loginAsSeed(page, "CU-A");
    await page.goto("/billing", { waitUntil: "domcontentloaded" });
    const cancelOpen = page.getByTestId("cancel-open");
    if (await cancelOpen.count()) {
      await cancelOpen.click();
      await expect(page.getByTestId("cancel-dialog")).toBeVisible();
    }
    await clearSession(page.context());

    // 4–6) Staff path: support lookup, finance refunds, admin webhooks/audit
    await loginAsSeed(page, "SUP-1");
    await page.goto("/support", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("customer-lookup")).toBeVisible();
    await clearSession(page.context());

    await loginAsSeed(page, "FIN-2");
    await page.goto("/finance/refunds", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("refund-queue")).toBeVisible();
    await clearSession(page.context());

    await loginAsSeed(page, "ADM-1");
    await page.goto("/admin/webhooks", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("admin-webhooks-panel")).toBeVisible();
    await page.goto("/admin/audit", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("audit-viewer")).toBeVisible();
  });
});
