/**
 * Local/CI `next build` helper.
 * The build needs NO app configuration or secrets (FJ2): nothing reads env at import time
 * (Prisma and Stripe clients are created on first use) and src/instrumentation.ts validates
 * config only when the server starts. Never add dummy keys here.
 *
 * Clears `.next` first and takes `.next-build.lock` so two builds cannot race
 * the same tree (Windows + `output: "standalone"` → ENOENT on `*.nft.json` /
 * manifests). Retries once after a fresh clean if the first attempt fails.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const root = process.cwd();
const lockPath = path.join(root, ".next-build.lock");
const nextDir = path.join(root, ".next");
const STALE_MS = 10 * 60 * 1000;

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function acquireLock() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const fd = openSync(lockPath, "wx");
      writeFileSync(fd, `${process.pid}\n${new Date().toISOString()}\n`);
      closeSync(fd);
      return;
    } catch (err) {
      if (!err || typeof err !== "object" || !("code" in err) || err.code !== "EEXIST") {
        throw err;
      }
      try {
        const age = Date.now() - statSync(lockPath).mtimeMs;
        if (age > STALE_MS) {
          unlinkSync(lockPath);
          continue;
        }
        const holder = readFileSync(lockPath, "utf8").trim().split("\n")[0] ?? "?";
        if (attempt === 0) {
          console.warn(`build-local: waiting on lock held by pid ${holder}…`);
        }
      } catch {
        try {
          unlinkSync(lockPath);
        } catch {
          /* ignore */
        }
        continue;
      }
      sleepSync(1000);
    }
  }
  throw new Error("Timed out waiting for .next-build.lock");
}

function releaseLock() {
  try {
    unlinkSync(lockPath);
  } catch {
    /* ignore */
  }
}

function cleanNext() {
  rmSync(nextDir, { recursive: true, force: true });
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

acquireLock();
try {
  cleanNext();
  let code = await runBuildOnce();
  if (code !== 0) {
    console.warn("\nbuild-local: first attempt failed; cleaning .next and retrying once…\n");
    cleanNext();
    code = await runBuildOnce();
  }
  releaseLock();
  process.exit(code);
} catch (err) {
  releaseLock();
  console.error(err);
  process.exit(1);
}
