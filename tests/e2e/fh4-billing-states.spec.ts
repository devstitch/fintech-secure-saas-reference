import { expect, test } from "@playwright/test";

/**
 * FH4-T5 companion: without a live Stripe test clock, assert the billing route is gated and
 * that unauthenticated visitors never see another account's billing chrome.
 * Full grace→portal→active with Stripe clocks is covered in FH12.
 */
test.describe("FH4 billing access", () => {
  test("FH4-T5 unauthenticated /billing does not render customer billing overview", async ({
    page,
  }) => {
    const response = await page.goto("/billing", { waitUntil: "domcontentloaded" });
    expect(response).not.toBeNull();
    // Customer layout redirects anonymous users to login (or shows login).
    await expect(page.getByTestId("billing-overview")).toHaveCount(0);
    const url = page.url();
    expect(url.includes("/login") || url.includes("/billing")).toBe(true);
  });
});
