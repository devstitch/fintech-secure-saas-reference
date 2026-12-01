import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const forbiddenComponent = path.join(root, "src/components/_j1_t2_forbidden.tsx");
const forbiddenClient = path.join(root, "src/components/_j1_t3_client.tsx");
const pagePath = path.join(root, "src/app/page.tsx");
const lockPath = path.join(root, ".j1-boundary.lock");

const CANONICAL_PAGE = `// Placeholder home page from FJ1. The UI workstream (FH1/FH2) replaces it with the pricing shell.
export default function HomePage() {
  return (
    <main>
      <h1>FinTech Secure SaaS</h1>
      <p>Stripe test mode only. Synthetic data only.</p>
    </main>
  );
}
`;

function removeIfExists(file: string) {
  // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed temp paths
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function restoreTree() {
  removeIfExists(forbiddenComponent);
  removeIfExists(forbiddenClient);
  // Always put page.tsx back — J1-T3 rewrites it for the probe build.
  fs.writeFileSync(pagePath, CANONICAL_PAGE, "utf8");
  removeIfExists(lockPath);
}

beforeEach(() => {
  restoreTree();
});

afterEach(() => {
  restoreTree();
});

describe("J1 import boundary tooling", () => {
  it(
    'J1-T2 lint fails if a file in src/components imports "@/server/config/env"',
    () => {
      fs.writeFileSync(
        forbiddenComponent,
        `import "@/server/config/env";\nexport const leak = true;\n`,
        "utf8",
      );

      let failed = false;
      let output = "";
      try {
        execFileSync(
          process.execPath,
          [
            path.join(root, "node_modules/eslint/bin/eslint.js"),
            forbiddenComponent,
            "--max-warnings",
            "0",
          ],
          { cwd: root, encoding: "utf8", timeout: 60_000 },
        );
      } catch (error) {
        failed = true;
        const err = error as { stdout?: string; stderr?: string };
        output = `${err.stdout ?? ""}${err.stderr ?? ""}`;
      }

      expect(failed).toBe(true);
      expect(output).toMatch(/no-restricted-imports|src\/server/i);
    },
    60_000,
  );

  it(
    'J1-T3 build fails if a Client Component imports a module containing import "server-only"',
    () => {
      // Serialize against parallel `npm run build` (prebuild waits on this lock).
      fs.writeFileSync(lockPath, `${process.pid}\n`, "utf8");

      let failed = false;
      let output = "";
      try {
        fs.writeFileSync(
          forbiddenClient,
          `"use client";\nimport "@/server/config";\nexport function Leak() { return null; }\n`,
          "utf8",
        );

        // Wire the forbidden client into the app tree so Next includes it in the client graph.
        fs.writeFileSync(
          pagePath,
          `import { Leak } from "@/components/_j1_t3_client";\nexport default function HomePage() {\n  return (\n    <main>\n      SecureFlow\n      <Leak />\n    </main>\n  );\n}\n`,
          "utf8",
        );

        output = execFileSync(
          process.execPath,
          [path.join(root, "node_modules/next/dist/bin/next"), "build"],
          {
            cwd: root,
            encoding: "utf8",
            env: {
              ...process.env,
              NEXT_TELEMETRY_DISABLED: "1",
              // Avoid competing with a leftover turbopack/webpack lock from other runs.
              NEXT_PRIVATE_SKIP_MEMORY_WARNINGS: "1",
            },
            timeout: 240_000,
            maxBuffer: 10 * 1024 * 1024,
          },
        );
      } catch (error) {
        failed = true;
        const err = error as { stdout?: string; stderr?: string; message?: string };
        output = `${err.stdout ?? ""}${err.stderr ?? ""}${err.message ?? ""}`;
      } finally {
        restoreTree();
      }

      expect(failed).toBe(true);
      expect(output).toMatch(/server-only|You're importing a component that needs/i);
    },
    300_000,
  );
});
