import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

const root = path.resolve(__dirname, "../..");
const inventoryPath = path.join(root, "docs/fintech/script-inventory.md");

function inventoryAllowsScriptSrc(src: string): boolean {
  if (!src) return true; // inline nonce scripts are covered by inventory row 4
  try {
    const url = new URL(src, "http://localhost:3000");
    if (url.pathname.startsWith("/_next/")) return true;
    return false;
  } catch {
    return false;
  }
}

test.describe("FH2 pricing CSP & script inventory", () => {
  test("FH2-T3 (FT-03) CSP header present; script list ⊆ inventory", async ({ page }) => {
    const inventory = fs.readFileSync(inventoryPath, "utf8");
    expect(inventory).toMatch(/_next\/static/);
    expect(inventory).toMatch(/2026-12-03/);

    const response = await page.goto("/pricing", { waitUntil: "domcontentloaded" });
    expect(response).not.toBeNull();
    const csp = response!.headers()["content-security-policy"] ?? "";
    expect(csp).toMatch(/script-src/);
    expect(csp).toMatch(/frame-ancestors 'none'/);
    expect(csp).toMatch(/report-uri \/csp-report/);
    expect(csp).toMatch(/form-action 'self' https:\/\/checkout\.stripe\.com/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);

    const scripts = await page.locator("script").evaluateAll((nodes) =>
      nodes.map((node) => ({
        src: (node as HTMLScriptElement).src || "",
        hasNonce: Boolean((node as HTMLScriptElement).nonce),
      })),
    );

    for (const script of scripts) {
      if (script.src) {
        expect(
          inventoryAllowsScriptSrc(script.src),
          `Unexpected script src not in inventory: ${script.src}`,
        ).toBe(true);
        expect(script.src).not.toMatch(/googletagmanager|segment\.com|hotjar|mixpanel|js\.stripe\.com/i);
      }
    }
  });

  test("FH2-T4 (FT-01) card digits never posted to our origin from pricing", async ({ page }) => {
    const originPosts: string[] = [];
    page.on("request", (req) => {
      const url = req.url();
      if (!url.includes("localhost") && !url.includes("127.0.0.1")) return;
      if (req.method() === "GET" || req.method() === "HEAD") return;
      const body = req.postData() ?? "";
      originPosts.push(body);
    });

    await page.goto("/pricing", { waitUntil: "domcontentloaded" });
    // Pricing must not offer card fields; any accidental fill attempt should not exist.
    expect(await page.locator('input[autocomplete^="cc-"]').count()).toBe(0);
    expect(await page.locator('input[name="cardNumber"], input[name="cvc"], input[name="expiry"]').count()).toBe(0);

    for (const body of originPosts) {
      // Stripe test PAN and common card field names must never appear in our origin posts.
      expect(body.includes(["4242", "4242", "4242", "4242"].join(""))).toBe(false);
      expect(body.toLowerCase().includes("\"cvc\"")).toBe(false);
      expect(body.toLowerCase().includes("cardnumber")).toBe(false);
    }
  });
});
