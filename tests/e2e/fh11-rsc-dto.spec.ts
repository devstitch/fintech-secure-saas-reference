import { expect, test } from "@playwright/test";
import {
  ADMIN_FORBIDDEN_KEYS,
  SUPPORT_FORBIDDEN_KEYS,
} from "../../src/shared/dto-allowlists";

/**
 * FH11-T2 (Playwright): inspect public HTML / Next payloads for role-forbidden fields.
 * Authenticated RSC trees are covered in web unit allowlist tests; this catches
 * accidental serialization of finance-only keys into public documents.
 */
test.describe("FH11 RSC / client payload field hygiene", () => {
  test("public pages do not embed support/admin-forbidden finance fields", async ({ page }) => {
    for (const path of ["/", "/pricing", "/login"]) {
      const res = await page.goto(path, { waitUntil: "domcontentloaded" });
      expect(res, path).not.toBeNull();
      const html = await page.content();
      for (const key of [...SUPPORT_FORBIDDEN_KEYS, ...ADMIN_FORBIDDEN_KEYS]) {
        // Attribute/JSON key shape: "billingAddress" or billingAddress:
        expect(html, `${path} leaked ${key}`).not.toMatch(
          new RegExp(`["']${key}["']\\s*:|\\b${key}\\b\\s*=`, "i"),
        );
      }
      expect(html).not.toMatch(/\bsk_(?:live|test)_/);
      expect(html).not.toMatch(/\brk_(?:live|test)_/);
      expect(html).not.toMatch(/\bwhsec_/);
    }
  });
});
