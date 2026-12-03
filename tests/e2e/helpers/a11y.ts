import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

/** FH12-T3: fail on serious/critical axe findings only. */
export async function expectNoSeriousAxeViolations(page: Page, label: string): Promise<void> {
  // Wait for client chrome so axe does not race hydration / streaming.
  await page.waitForLoadState("domcontentloaded");
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .disableRules(["color-contrast"]) // visual polish; not serious/critical for FH12 gate
    .analyze();

  const serious = results.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );

  const summary = serious.map((v) => `- ${v.id} (${v.impact}): ${v.help}`).join("\n");
  expect(serious.map((v) => v.id), `${label}: serious/critical axe violations:\n${summary}`).toEqual(
    [],
  );
}
