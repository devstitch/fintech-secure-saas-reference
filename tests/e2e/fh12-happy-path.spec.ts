import { expect, test } from "@playwright/test";
import {
  clearSession,
  e2ePrisma,
  ensureSeedUsers,
  loginAsSeed,
  SEED,
} from "./helpers/session";

/**
 * FH12-T1 — Happy path without live Stripe card entry.
 * Seed personas (ACTIVE / GRACE / staff consoles) prove the UI journey end-to-end.
 * Full Checkout + test-clock + refund-through-Stripe lives in fh12-stripe.spec.ts (@stripe).
 */
test.describe("FH12-T1 happy path (seed personas)", () => {
  test.beforeAll(async () => {
    await ensureSeedUsers();
  });

  test("CU-A ACTIVE billing → SUP-1 lookup → FIN refunds → ADM webhooks/audit → CU-B isolation", async ({
    page,
  }) => {
    const cuA = await e2ePrisma.user.findUniqueOrThrow({
      where: { email: SEED["CU-A"] },
      include: { account: true },
    });
    if (!cuA.account) throw new Error("CU-A missing account");

    // CU-A: active entitlement banner / overview
    await loginAsSeed(page, "CU-A");
    await page.goto("/billing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("billing-overview")).toBeVisible();
    await expect(page.getByTestId("entitlement-badge")).toHaveAttribute("data-entitlement", "ACTIVE");
    await clearSession(page.context());

    // CU-B: grace banner (renewal-failure stand-in without Stripe clocks)
    await loginAsSeed(page, "CU-B");
    await page.goto("/billing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("entitlement-banner")).toHaveAttribute("data-banner", "GRACE");
    await expect(page.getByTestId("entitlement-banner")).toContainText(/payment failed|Update your payment/i);
    await clearSession(page.context());

    // SUP-1: lookup form present; open CU-A detail (search stays POST-body-only on the form)
    await loginAsSeed(page, "SUP-1");
    await page.goto("/support", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("customer-lookup")).toBeVisible();
    await expect(page.getByTestId("lookup-form")).toBeVisible();
    await page.goto(`/support/customers/${cuA.account.id}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("support-customer-detail")).toBeVisible();
    const supportHtml = await page.content();
    expect(supportHtml).not.toMatch(/\b4242\b/);
    expect(supportHtml.toLowerCase()).not.toContain("billingaddress");
    await clearSession(page.context());

    // FIN-2: refunds queue reachable (approve path demoed when fixtures exist)
    await loginAsSeed(page, "FIN-2");
    await page.goto("/finance/refunds", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("refund-queue")).toBeVisible();
    await clearSession(page.context());

    // ADM-1: webhook history + audit
    await loginAsSeed(page, "ADM-1");
    await page.goto("/admin/webhooks", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("admin-webhooks-panel")).toBeVisible();
    await page.goto("/admin/audit", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("audit-viewer")).toBeVisible();
    await clearSession(page.context());

    // CU-B cannot see CU-A billing chrome / foreign account ids in their own overview
    await loginAsSeed(page, "CU-B");
    await page.goto("/billing", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("billing-overview")).toBeVisible();
    const html = await page.content();
    expect(html).not.toMatch(/cu-a@example\.test/i);
    expect(html).not.toMatch(/CU-A Synthetic/i);
  });
});
