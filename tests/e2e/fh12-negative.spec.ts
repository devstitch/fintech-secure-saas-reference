import { expect, test } from "@playwright/test";
import {
  cleanupRefundFixture,
  cleanupWebhookFixture,
  seedDeadWebhook,
  seedLargeSelfRefund,
} from "./helpers/fixtures";
import { clearSession, ensureSeedUsers, loginAsSeed } from "./helpers/session";

/**
 * FH12-T2 — Negative e2e: cross-role pages, self-approve dual refund, replay without step-up.
 * Wrong roles get Not Found (same as missing) — never role names or why.
 */
test.describe("FH12-T2 negative e2e", () => {
  test.beforeAll(async () => {
    await ensureSeedUsers();
  });

  test("support cannot open finance pages; customer cannot open staff pages", async ({ page }) => {
    await loginAsSeed(page, "SUP-1");
    await page.goto("/finance", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
    const financeBody = await page.locator("main").innerText();
    expect(financeBody.toLowerCase()).not.toMatch(/finance role|admin|permission denied reason/);
    await clearSession(page.context());

    await loginAsSeed(page, "CU-A");
    for (const path of ["/support", "/finance", "/admin", "/finance/refunds", "/admin/webhooks"]) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
      const text = await page.locator("body").innerText();
      expect(text).not.toMatch(/\bSUPPORT\b|\bFINANCE\b|\bADMIN\b/);
      expect(text.toLowerCase()).not.toContain("you don't have permission for this action");
    }
  });

  test("requester cannot approve own large refund (dual approval)", async ({ page }) => {
    const fixture = await seedLargeSelfRefund();
    try {
      await loginAsSeed(page, "FIN-1");
      await page.goto("/finance/refunds", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("refund-queue")).toBeVisible();

      const openBtn = page.getByTestId(`approve-open-${fixture.refundId}`);
      await expect(openBtn).toBeDisabled();
      await expect(page.getByTestId(`approve-disabled-reason-${fixture.refundId}`)).toContainText(
        /Another Finance user must approve/i,
      );
      await clearSession(page.context());

      // API hard gate with fresh step-up (UI disabled is not enough)
      await loginAsSeed(page, "FIN-1", { stepUp: true });
      const origin = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
      const res = await page.request.post(
        `/api/finance/refund-requests/${fixture.refundId}/approve`,
        {
          headers: {
            "x-client-request-id": crypto.randomUUID(),
            origin,
            "content-type": "application/json",
          },
        },
      );
      expect(res.status()).toBe(403);
      const body = await res.text();
      expect(body.toLowerCase()).not.toContain("requester");
      expect(body.toLowerCase()).not.toContain("dual");
    } finally {
      await cleanupRefundFixture(fixture);
      await clearSession(page.context());
    }
  });

  test("webhook replay without step-up surfaces step-up gate", async ({ page }) => {
    const { id } = await seedDeadWebhook();
    try {
      // MFA complete, but no stepUpAt — dangerous action must demand step-up
      await loginAsSeed(page, "ADM-1", { stepUp: false });
      await page.goto("/admin/webhooks", { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("admin-webhooks-panel")).toBeVisible();
      // Replay affordance is server-rendered for DEAD rows
      await expect(page.getByTestId(`webhook-replay-open-${id}`)).toBeVisible();

      const origin = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
      const res = await page.request.post(`/api/admin/webhooks/${id}/replay`, {
        headers: {
          origin,
          "content-type": "application/json",
          "x-client-request-id": crypto.randomUUID(),
        },
        data: { reason: "FH12 negative API replay without step-up" },
      });
      expect(res.status()).toBe(403);
      const body = (await res.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("STEP_UP_REQUIRED");

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(page.getByTestId(`webhook-status-${id}`)).toHaveText(/DEAD/i);
    } finally {
      await cleanupWebhookFixture(id);
      await clearSession(page.context());
    }
  });
});
