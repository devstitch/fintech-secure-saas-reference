/**
 * Local/CI `next build` helper.
 * `next build` sets NODE_ENV=production, so server env validation rejects
 * .env.example placeholders and COOKIE_SECURE=false. Overrides apply only
 * to this process — .env is not modified.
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

/** Non-secret values used only when neither .env nor the shell provides them. */
const defaults = {
  APP_ORIGIN: "http://localhost:3000",
  LOG_LEVEL: "info",
};

const overrides = {
  COOKIE_SECURE: "true",
  POSTGRES_PASSWORD: "local-build-postgres",
  SF_APP_PASSWORD: "local-build-app",
  SF_MIGRATOR_PASSWORD: "local-build-migrator",
  DATABASE_URL:
    "postgresql://sf_app:local-build-app@127.0.0.1:5432/fintech_secure_saas?sslmode=verify-full",
  DATABASE_MIGRATOR_URL:
    "postgresql://sf_migrator:local-build-migrator@127.0.0.1:5432/fintech_secure_saas?sslmode=verify-full",
  FIELD_ENCRYPTION_KEY_VERSION: "v1",
  FIELD_ENCRYPTION_KEYRING: '{"v1":"BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc="}',
  MFA_ISSUER: "FinTech Secure SaaS",
  MFA_SECRET_KEY_VERSION: "v1",
  AUDIT_SEARCH_HMAC_KEY: "CAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAg=",
  // Build-only dummies: nothing connects to Stripe at build time. FJ2 revisits these once the
  // production guard refuses test keys (build must not need a real key of either kind).
  STRIPE_SECRET_KEY: "rk_test_xxxxxxxxxxxxxxxxxxxxxxxx",
  STRIPE_WEBHOOK_SECRET: "whsec_xxxxxxxxxxxxxxxxxxxxxxxx",
  STRIPE_MODE: "test",
  KYC_ADAPTER: "mock",
  KYC_WEBHOOK_SECRET: "kyc-xxxxxxxxxxxxxxxxxxxxxxxx",
};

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
      env: { ...defaults, ...process.env, ...overrides },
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
