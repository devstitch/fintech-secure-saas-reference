import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { containsCardNumber, luhnValid, redactCardNumbers, redactSecrets } from "@/server/http/card-guard";

const root = path.resolve(__dirname, "../..");
const pan = (...groups: string[]) => groups.join("");

/**
 * FT parts that need a browser or rendered pages (UI workstream, FH*). The server side of each is
 * covered where possible (see the FT-01 / FT-27 server tests).
 */
export const UI_ONLY: Record<string, string> = {
  "FT-01": "browser network capture on Stripe Checkout (server part: FJ6-T6)",
  "FT-03": "CSP + script inventory on pricing/checkout pages (UI: src/middleware.ts, FH2)",
  "FT-27": "RSC payloads / rendered pages per role (server part: role DTO responses)",
};

describe("FJ15 card guard & FT coverage", () => {
  it("FJ15-T1b detector: card formats flagged; UUIDs, amounts, timestamps and ids are not", () => {
    // Card values are assembled at runtime so no PAN-shaped literal sits in the repo (FT-28).
    const g = ["4242", "4242", "4242", "4242"];
    const amex = ["3782", "822463", "10005"];
    for (const card of [g.join(""), g.join(" "), g.join("-"), amex.join(""), amex.join(" ")]) {
      expect(containsCardNumber(`x ${card} y`), card).toBe(true);
    }
    expect(containsCardNumber(`Pw-${pan("4000", "0000", "0000", "0002")}-long`)).toBe(true);
    for (const safe of [
      "00000000-0000-4000-8000-0000000000ff",
      "123e4567-e89b-42d3-a456-426614174000",
      '{"amountCents":20000,"size":100}',
      "2026-12-01T12:00:00.000Z",
      pan("4242", "4242", "4242", "4241"), // fails Luhn
      "1234 5678",
    ]) {
      expect(containsCardNumber(safe), safe).toBe(false);
    }
    expect(luhnValid("79927398713")).toBe(false); // too short for a card
    expect(redactCardNumbers(`paid ${["4242", "4242", "4242", "4242"].join(" ")} ok`)).toBe("paid [REDACTED_PAN] ok");
    expect(redactSecrets(`k=${["whsec", "abcDEF123456"].join("_")}`)).toBe("k=[REDACTED_SECRET]");
  });

  it("FJ15-T2 every FT-01..FT-30 has a named test, or is listed UI-only with the reason", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else if (/\.test\.tsx?$/.test(e.name)) files.push(full);
      }
    };
    walk(path.join(root, "tests"));
    const covered = new Set<string>();
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      // eslint-disable-next-line security/detect-unsafe-regex -- runs on our own test sources
      for (const m of src.matchAll(/\bit(?:\.skipIf\([^)]*\))?\(\s*["'`]([^"'`]+)["'`]/g)) {
        // A range such as "FT-01..FT-30" (this test's own title) covers nothing.
        const title = m[1]!.replace(/FT-\d{2}\.\.FT-\d{2}/g, "");
        for (const id of title.matchAll(/\bFT-(\d{2})\b/g)) covered.add(`FT-${id[1]}`);
      }
    }
    const missing: string[] = [];
    for (let n = 1; n <= 30; n++) {
      const id = `FT-${String(n).padStart(2, "0")}`;
      if (!covered.has(id) && !Object.prototype.hasOwnProperty.call(UI_ONLY, id)) missing.push(id);
    }
    expect(missing).toEqual([]);
    // Everything except FT-03 has at least a server-side test.
    expect([...covered].sort()).toEqual(
      Array.from({ length: 30 }, (_, i) => `FT-${String(i + 1).padStart(2, "0")}`).filter((id) => id !== "FT-03"),
    );
  });
});
