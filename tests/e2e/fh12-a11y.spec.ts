import { expect, test } from "@playwright/test";
import { expectNoSeriousAxeViolations } from "./helpers/a11y";
import { clearSession, ensureSeedUsers, loginAsSeed, type SeedKey } from "./helpers/session";

const PUBLIC_SCREENS = ["/", "/pricing", "/login"] as const;

const ROLE_SCREENS: { key: SeedKey; paths: readonly string[] }[] = [
  { key: "CU-A", paths: ["/billing", "/kyc"] },
  { key: "CU-B", paths: ["/billing"] },
  { key: "SUP-1", paths: ["/support"] },
  {
    key: "FIN-1",
    paths: ["/finance", "/finance/refunds", "/finance/audit"],
  },
  {
    key: "ADM-1",
    paths: [
      "/admin",
      "/admin/users",
      "/admin/webhooks",
      "/admin/access-review",
      "/admin/audit",
      "/admin/kyc",
    ],
  },
];

/**
 * FH12-T3 — axe serious/critical = 0 on every screen; keyboard-only nav smoke per role.
 */
test.describe("FH12-T3 accessibility", () => {
  test.beforeAll(async () => {
    await ensureSeedUsers();
  });

  test("axe: public screens have zero serious/critical", async ({ page }) => {
    for (const path of PUBLIC_SCREENS) {
      await page.goto(path, { waitUntil: "domcontentloaded" });
      await expectNoSeriousAxeViolations(page, path);
    }
  });

  test("axe: authenticated screens per role have zero serious/critical", async ({ page }) => {
    // Many screens × axe can exceed the default 30s budget on cold Next dev.
    test.setTimeout(180_000);
    for (const { key, paths } of ROLE_SCREENS) {
      await loginAsSeed(page, key);
      for (const path of paths) {
        await page.goto(path, { waitUntil: "domcontentloaded" });
        await expect(page.getByTestId("role-shell")).toBeVisible();
        await expectNoSeriousAxeViolations(page, `${key} ${path}`);
      }
      await clearSession(page.context());
    }
  });

  test("keyboard-only: each role can Tab to area nav and activate a link", async ({ page }) => {
    for (const { key, paths } of ROLE_SCREENS) {
      const home = paths[0]!;
      await loginAsSeed(page, key);
      await page.goto(home, { waitUntil: "domcontentloaded" });
      await expect(page.getByTestId("role-nav")).toBeVisible();

      // Move focus into the document, then Tab until the area nav receives focus.
      await page.locator("body").click({ position: { x: 2, y: 2 } });
      let focusedNav = false;
      for (let i = 0; i < 40; i += 1) {
        await page.keyboard.press("Tab");
        const inNav = await page.evaluate(() => {
          const nav = document.querySelector('[data-testid="role-nav"]');
          const el = document.activeElement;
          return Boolean(nav && el && nav.contains(el) && el.tagName === "A");
        });
        if (inNav) {
          focusedNav = true;
          break;
        }
      }
      expect(focusedNav, `${key}: keyboard focus never reached role-nav`).toBe(true);

      if (paths.length > 1) {
        await page.keyboard.press("Enter");
        await page.waitForLoadState("domcontentloaded");
        await expect(page.getByTestId("role-shell")).toBeVisible();
      }

      await clearSession(page.context());
    }
  });
});
