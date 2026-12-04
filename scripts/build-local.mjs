/**
 * Local/CI `next build` helper.
 * The build needs NO app configuration or secrets (FJ2): nothing reads env at import time
 * (Prisma and Stripe clients are created on first use) and src/instrumentation.ts validates
 * config only when the server starts. Never add dummy keys here.
 *
 * Clears `.next` first and takes `.next-build.lock` so two builds cannot race
 * the same tree (Windows + `output: "standalone"` → ENOENT on `*.nft.json` /
 * manifests). Retries once after a fresh clean if the first attempt fails.
 *
 * Also waits out / cleans J1 boundary probes so a parallel `vitest` J1-T3 cannot
 * leave `_j1_t3_client.tsx` in the client graph mid-build.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { rmSync } from "node:fs";
import path from "node:path";
import {
  acquireBuildTreeLock,
  releaseBuildTreeLock,
} from "./build-tree-lock.mjs";
import {
  assertNoJ1Fixtures,
  cleanJ1Fixtures,
  waitForJ1Lock,
} from "./clean-j1-fixtures.mjs";

const root = process.cwd();
const nextDir = path.join(root, ".next");

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Windows can return ENOTEMPTY while Next still holds handles — retry. */
function cleanNext() {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      rmSync(nextDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      return;
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err ? String(err.code) : "";
      if (code !== "ENOTEMPTY" && code !== "EBUSY" && code !== "EPERM") {
        throw err;
      }
      if (attempt === 7) throw err;
      sleepSync(250 * (attempt + 1));
    }
  }
}

function prepareSources() {
  // Wait for any in-flight J1-T3, scrub probes, then refuse to build if any remain.
  waitForJ1Lock();
  cleanJ1Fixtures({ wait: false });
  assertNoJ1Fixtures();
}

function runBuildOnce() {
  const require = createRequire(import.meta.url);
  const nextBin = require.resolve("next/dist/bin/next");
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [nextBin, "build"], {
      stdio: "inherit",
      shell: false,
      env: { ...process.env },
      cwd: root,
    });
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

acquireBuildTreeLock({ label: "build-local" });
try {
  prepareSources();
  cleanNext();
  let code = await runBuildOnce();
  if (code !== 0) {
    console.warn("\nbuild-local: first attempt failed; cleaning .next and retrying once…\n");
    prepareSources();
    cleanNext();
    code = await runBuildOnce();
  }
  releaseBuildTreeLock();
  process.exit(code);
} catch (err) {
  releaseBuildTreeLock();
  console.error(err);
  process.exit(1);
}
