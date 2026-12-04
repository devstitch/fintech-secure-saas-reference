import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * FJ2-T5 (FT-30): the Stripe rules in .gitleaks.toml catch fake Stripe credentials written to a
 * temp dir — never the repo. Resolves gitleaks from GITLEAKS_BIN, tools/gitleaks/, or PATH
 * (scripts/ensure-gitleaks.mjs provisions the pinned binary). CI still sets GITLEAKS_BIN.
 *
 * The fake values are generated at runtime and joined from parts, so this file contains no
 * key-shaped literal for gitleaks to find in the repository itself.
 */
const root = path.resolve(__dirname, "../..");
const body = () => randomBytes(18).toString("base64").replace(/[^A-Za-z0-9]/g, "Q");

type Finding = { RuleID: string; File: string };

let bin: string | null = null;

beforeAll(async () => {
  const mod = await import(
    pathToFileURL(path.join(root, "scripts/ensure-gitleaks.mjs")).href
  );
  bin = (await mod.ensureGitleaks()) as string;
}, 120_000); // first run downloads the pinned binary

function scan(files: Record<string, string>): { exitCode: number; findings: Finding[] } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fj2-t5-"));
  const report = path.join(os.tmpdir(), `fj2-t5-${Date.now()}.json`);
  try {
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), content, "utf8");
    }
    let exitCode = 0;
    try {
      execFileSync(
        bin!,
        [
          "dir", dir,
          "--config", path.join(root, ".gitleaks.toml"),
          "--report-format", "json",
          "--report-path", report,
          "--redact", "--no-banner", "--exit-code", "1",
        ],
        { encoding: "utf8", stdio: "pipe" },
      );
    } catch (error) {
      exitCode = (error as { status?: number }).status ?? 1;
    }
    const findings = fs.existsSync(report) ? (JSON.parse(fs.readFileSync(report, "utf8")) as Finding[]) : [];
    return { exitCode, findings };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(report, { force: true });
  }
}

describe("FJ2 gitleaks Stripe rules", () => {
  it("FJ2-T5 (FT-30) gitleaks flags a fake sk_live_ and whsec_ in a fixture file", () => {
    expect(bin).toBeTruthy();
    const live = ["sk", "live", body()].join("_");
    const restrictedLive = ["rk", "live", body()].join("_");
    const test = ["rk", "test", body()].join("_");
    const webhook = ["whsec", body()].join("_");
    const { exitCode, findings } = scan({
      "config.env": `STRIPE_SECRET_KEY=${live}\nSTRIPE_WEBHOOK_SECRET=${webhook}\n`,
      "fixture.ts": `export const a = "${restrictedLive}";\nexport const b = "${test}";\n`,
    });
    expect(exitCode).toBe(1);
    const rules = findings.map((f) => f.RuleID);
    expect(rules).toContain("fintech-stripe-live-secret-key");
    expect(rules).toContain("fintech-stripe-webhook-secret");
    expect(rules).toContain("fintech-stripe-test-secret-key");
    // Every planted secret was caught (findings may also come from upstream default rules).
    expect(new Set(findings.map((f) => path.basename(f.File)))).toEqual(new Set(["config.env", "fixture.ts"]));
  });

  it("FJ2-T5b the obvious all-x dummies used by tests/CI are not flagged", () => {
    expect(bin).toBeTruthy();
    const { exitCode, findings } = scan({
      "dummies.ts": [
        `export const k = "${["rk", "test", "x".repeat(24)].join("_")}";`,
        `export const l = "${["rk", "live", "x".repeat(24)].join("_")}";`,
        `export const w = "${["whsec", "x".repeat(24)].join("_")}";`,
        "",
      ].join("\n"),
    });
    expect(findings.filter((f) => f.RuleID.startsWith("fintech-stripe"))).toEqual([]);
    expect(exitCode).toBe(0);
  });
});
