import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const script = path.join(root, "scripts/db-migrate.mjs");

/** Runs the script from an empty temp dir (no .env) with a controlled migrator URL. */
function run(migratorUrl: string | undefined) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "sf-migrate-"));
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.DATABASE_MIGRATOR_URL;
  if (migratorUrl !== undefined) env.DATABASE_MIGRATOR_URL = migratorUrl;
  return spawnSync(process.execPath, [script], { cwd, env, encoding: "utf8" });
}

describe("M-18 db:migrate runs as the migrator role", () => {
  it("M18-T1 npm run db:migrate and CI both go through scripts/db-migrate.mjs", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["db:migrate"]).toBe("node scripts/db-migrate.mjs");
    const ci = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
    // eslint-disable-next-line security/detect-unsafe-regex -- test-only pattern on a fixed string
    expect(ci).toMatch(/name: Migrate\r?\n(\s+#.*\r?\n)?\s+run: npm run db:migrate/);
    const src = fs.readFileSync(script, "utf8");
    expect(src).toMatch(/DATABASE_URL: migratorUrl/);
  });

  it("M18-T2 refuses to run without DATABASE_MIGRATOR_URL or as sf_app", () => {
    const missing = run(undefined);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(/DATABASE_MIGRATOR_URL is not set/);

    const asApp = run("postgresql://sf_app:pw@127.0.0.1:1/x");
    expect(asApp.status).toBe(1);
    expect(asApp.stderr).toMatch(/sf_migrator/);
    expect(`${asApp.stdout}${asApp.stderr}`).not.toContain("pw@"); // URL never printed
  });
});
