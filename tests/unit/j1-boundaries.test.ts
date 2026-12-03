import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../..");
const forbiddenComponent = path.join(root, "src/components/_j1_t2_forbidden.tsx");
const forbiddenClient = path.join(root, "src/components/_j1_t3_client.tsx");
const pagePath = path.join(root, "src/app/page.tsx");
const lockPath = path.join(root, ".j1-boundary.lock");

const CANONICAL_PAGE = `import type { Metadata } from "next";
import { LandingPage } from "@/components/landing/landing-page";
import { getPricingPageData } from "@/server/queries/billing";

export const metadata: Metadata = {
  title: "FinTech Secure SaaS",
  description: "Subscription billing governed by signed server state. Stripe test mode only.",
};

export default async function HomePage() {
  const plans = await getPricingPageData();
  return <LandingPage plans={plans} />;
}
`;

type BuildTreeLock = {
  acquireBuildTreeLock: (opts?: { label?: string; timeoutMs?: number }) => void;
  releaseBuildTreeLock: () => void;
};

async function loadBuildTreeLock(): Promise<BuildTreeLock> {
  return import(
    pathToFileURL(path.join(root, "scripts/build-tree-lock.mjs")).href
  ) as Promise<BuildTreeLock>;
}

/** Only release `.next-build.lock` when this process acquired it (never steal build-local's). */
let heldBuildLock = false;
let releaseBuildTreeLockFn: (() => void) | null = null;

function removeIfExists(file: string) {
  if (fs.existsSync(file)) fs.unlinkSync(file);
}

function restoreTree() {
  removeIfExists(forbiddenComponent);
  removeIfExists(forbiddenClient);
  // Always put page.tsx back — J1-T3 rewrites it for the probe build.
  fs.writeFileSync(pagePath, CANONICAL_PAGE, "utf8");
  removeIfExists(lockPath);
}

function releaseHeldBuildLock() {
  if (!heldBuildLock) return;
  heldBuildLock = false;
  try {
    releaseBuildTreeLockFn?.();
  } catch {
    /* ignore */
  }
  releaseBuildTreeLockFn = null;
}

// Crash / interrupt safety: scrub probes only. Do not unlink another process's build lock.
process.on("exit", () => {
  restoreTree();
  releaseHeldBuildLock();
});

beforeEach(() => {
  restoreTree();
});

afterEach(() => {
  restoreTree();
  releaseHeldBuildLock();
});

afterAll(() => {
  restoreTree();
  releaseHeldBuildLock();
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
    async () => {
      const { acquireBuildTreeLock, releaseBuildTreeLock } = await loadBuildTreeLock();

      // Hold the same lock as build-local for the whole probe window, and signal
      // clean-j1 / prebuild via .j1-boundary.lock.
      acquireBuildTreeLock({ label: "j1-t3" });
      heldBuildLock = true;
      releaseBuildTreeLockFn = releaseBuildTreeLock;
      fs.writeFileSync(lockPath, `${process.pid}\n${Date.now()}\n`, "utf8");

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
        releaseHeldBuildLock();
      }

      expect(failed).toBe(true);
      expect(output).toMatch(/server-only|You're importing a component that needs/i);
    },
    300_000,
  );
});
