/**
 * Shared exclusive lock for anything that mutates the Next app tree or `.next`
 * (`npm run build` / build-local, and J1-T3 probe builds).
 */
import {
  closeSync,
  openSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

const root = process.cwd();
export const BUILD_LOCK_PATH = path.join(root, ".next-build.lock");
const STALE_MS = 10 * 60 * 1000;

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * @param {{ label?: string, timeoutMs?: number }} [opts]
 */
export function acquireBuildTreeLock(opts = {}) {
  const label = opts.label ?? "build-tree-lock";
  const timeoutMs = opts.timeoutMs ?? 300_000;
  const deadline = Date.now() + timeoutMs;
  let attempt = 0;

  while (Date.now() < deadline) {
    try {
      const fd = openSync(BUILD_LOCK_PATH, "wx");
      writeFileSync(fd, `${process.pid}\n${new Date().toISOString()}\n${label}\n`);
      closeSync(fd);
      return;
    } catch (err) {
      if (!err || typeof err !== "object" || !("code" in err) || err.code !== "EEXIST") {
        throw err;
      }
      try {
        const age = Date.now() - statSync(BUILD_LOCK_PATH).mtimeMs;
        if (age > STALE_MS) {
          unlinkSync(BUILD_LOCK_PATH);
          continue;
        }
        const holder = readFileSync(BUILD_LOCK_PATH, "utf8").trim().split("\n")[0] ?? "?";
        if (attempt === 0) {
          console.warn(`${label}: waiting on .next-build.lock held by pid ${holder}…`);
        }
      } catch {
        try {
          unlinkSync(BUILD_LOCK_PATH);
        } catch {
          /* ignore */
        }
        continue;
      }
      attempt += 1;
      sleepSync(500);
    }
  }
  throw new Error(`${label}: timed out waiting for .next-build.lock`);
}

export function releaseBuildTreeLock() {
  try {
    unlinkSync(BUILD_LOCK_PATH);
  } catch {
    /* ignore */
  }
}
