/**
 * Remove J1 boundary-test fixtures that can be left on disk if a test is
 * interrupted or overlaps with `next build` (J1-T2 / J1-T3 write under src/).
 *
 * When `.j1-boundary.lock` is present (J1-T3 mid-flight), wait so a parallel
 * `npm run build` does not compile the probe files.
 *
 * Exportable: `import { cleanJ1Fixtures } from "./clean-j1-fixtures.mjs"` from build-local.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = process.cwd();
const lockPath = path.join(root, ".j1-boundary.lock");
const componentsDir = path.join(root, "src", "components");
const pagePath = path.join(root, "src", "app", "page.tsx");

export const CANONICAL_PAGE = `// Placeholder home page from FJ1. The UI workstream (FH1/FH2) replaces it with the pricing shell.
export default function HomePage() {
  return (
    <main>
      <h1>FinTech Secure SaaS</h1>
      <p>Stripe test mode only. Synthetic data only.</p>
    </main>
  );
}
`;

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const J1_LOCK_STALE_MS = 10 * 60 * 1000;

function pidAlive(pid) {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Drop a crashed / abandoned `.j1-boundary.lock` (age or dead PID). */
function clearStaleJ1Lock() {
  if (!fs.existsSync(lockPath)) return false;
  try {
    const raw = fs.readFileSync(lockPath, "utf8");
    const [pidLine, tsLine] = raw.trim().split(/\r?\n/);
    const pid = Number(pidLine);
    const writtenAt = Number(tsLine);
    const age = Number.isFinite(writtenAt)
      ? Date.now() - writtenAt
      : Date.now() - fs.statSync(lockPath).mtimeMs;
    if (age > J1_LOCK_STALE_MS || !pidAlive(pid)) {
      fs.unlinkSync(lockPath);
      return true;
    }
  } catch {
    try {
      fs.unlinkSync(lockPath);
      return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

/** Wait until J1-T3 releases `.j1-boundary.lock` (or timeout). */
export function waitForJ1Lock(opts = {}) {
  const waitMs = Number(opts.waitMs ?? process.env.J1_LOCK_WAIT_MS ?? 300_000);
  const pollMs = Number(opts.pollMs ?? 500);
  const deadline = Date.now() + waitMs;
  clearStaleJ1Lock();
  while (fs.existsSync(lockPath) && Date.now() < deadline) {
    sleepSync(pollMs);
    clearStaleJ1Lock();
  }
  if (fs.existsSync(lockPath)) {
    throw new Error(
      "clean-j1-fixtures: timed out waiting for .j1-boundary.lock (J1-T3 still running?). Retry after unit tests finish.",
    );
  }
}

/** Delete `_j1_*` probe files and restore page.tsx if it still imports them. */
export function cleanJ1Fixtures(opts = {}) {
  const log = opts.quiet
    ? () => {}
    : (msg) => {
        console.log(msg);
      };

  if (opts.wait !== false) {
    waitForJ1Lock(opts);
  }

  let removed = 0;

  if (fs.existsSync(componentsDir)) {
    for (const name of fs.readdirSync(componentsDir)) {
      if (!/^_j1_.*\.(tsx|ts|jsx|js)$/.test(name)) continue;
      fs.unlinkSync(path.join(componentsDir, name));
      removed += 1;
      log(`clean-j1-fixtures: removed src/components/${name}`);
    }
  }

  if (fs.existsSync(pagePath)) {
    const page = fs.readFileSync(pagePath, "utf8");
    if (page.includes("_j1_t3_client") || /_j1_/.test(page)) {
      fs.writeFileSync(pagePath, CANONICAL_PAGE, "utf8");
      log("clean-j1-fixtures: restored src/app/page.tsx");
    }
  }

  // Stale lock from a crashed J1-T3 — safe once wait finished / wait skipped.
  if (fs.existsSync(lockPath) && opts.wait === false) {
    try {
      fs.unlinkSync(lockPath);
      log("clean-j1-fixtures: removed stale .j1-boundary.lock");
    } catch {
      /* ignore */
    }
  }

  if (removed === 0) {
    log("clean-j1-fixtures: ok");
  }

  return removed;
}

/** Fail fast if any J1 probe file is still present (call after clean). */
export function assertNoJ1Fixtures() {
  if (!fs.existsSync(componentsDir)) return;
  const leftover = fs
    .readdirSync(componentsDir)
    .filter((name) => /^_j1_.*\.(tsx|ts|jsx|js)$/.test(name));
  if (leftover.length) {
    throw new Error(
      `J1 probe fixtures still present under src/components: ${leftover.join(", ")}. Re-run clean-j1-fixtures.`,
    );
  }
  if (fs.existsSync(pagePath)) {
    const page = fs.readFileSync(pagePath, "utf8");
    if (page.includes("_j1_")) {
      throw new Error("src/app/page.tsx still references a J1 probe — restore the canonical page.");
    }
  }
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    cleanJ1Fixtures();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
