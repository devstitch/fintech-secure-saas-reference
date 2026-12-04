/**
 * Ensure a pinned gitleaks binary is available for FJ2-T5 (FT-30).
 * Downloads into tools/gitleaks/ (gitignored) with checksum verification.
 * Prints the absolute path on stdout for GITLEAKS_BIN.
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VERSION = "8.24.3";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const destDir = path.join(root, "tools", "gitleaks");

const ARCHIVES = {
  "linux-x64": {
    file: `gitleaks_${VERSION}_linux_x64.tar.gz`,
    sha256: "9991e0b2903da4c8f6122b5c3186448b927a5da4deef1fe45271c3793f4ee29c",
    binary: "gitleaks",
  },
  "win32-x64": {
    file: `gitleaks_${VERSION}_windows_x64.zip`,
    sha256: "3f1a35578631dbfe633cc5b49e6c906e55ff14a4bfd7336a10fb27fe33b6dcd2",
    binary: "gitleaks.exe",
  },
  "darwin-arm64": {
    file: `gitleaks_${VERSION}_darwin_arm64.tar.gz`,
    sha256: "b90f13bb8c90ab72083d9b0c842e39dafb82c0e5c3f872f407366b7a58909013",
    binary: "gitleaks",
  },
  "darwin-x64": {
    file: `gitleaks_${VERSION}_darwin_x64.tar.gz`,
    sha256: "41c44ae8ad1d6eef57d4526ad0fd67d8129eee9a856f55c2b3b9395fd3d9ec0f",
    binary: "gitleaks",
  },
};

function platformKey() {
  const p = process.platform;
  const a = process.arch;
  if (p === "win32" && a === "x64") return "win32-x64";
  if (p === "linux" && (a === "x64" || a === "x86_64")) return "linux-x64";
  if (p === "darwin" && a === "arm64") return "darwin-arm64";
  if (p === "darwin" && a === "x64") return "darwin-x64";
  return null;
}

function downloadOnce(url, dest) {
  return new Promise((resolve, reject) => {
    const out = fs.createWriteStream(dest);
    const req = https.get(url, { timeout: 120_000 }, (res) => {
      if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        out.close();
        fs.rmSync(dest, { force: true });
        downloadOnce(res.headers.location, dest).then(resolve, reject);
        return;
      }
      if (res.statusCode !== 200) {
        out.close();
        fs.rmSync(dest, { force: true });
        reject(new Error(`download ${url} → HTTP ${res.statusCode}`));
        return;
      }
      res.pipe(out);
      out.on("finish", () => out.close(() => resolve()));
      res.on("error", (err) => {
        out.close();
        fs.rmSync(dest, { force: true });
        reject(err);
      });
    });
    req.on("timeout", () => {
      req.destroy(new Error(`download timeout for ${url}`));
    });
    req.on("error", (err) => {
      out.close();
      fs.rmSync(dest, { force: true });
      reject(err);
    });
  });
}

async function download(url, dest, attempts = 4) {
  let lastErr;
  for (let i = 1; i <= attempts; i++) {
    try {
      await downloadOnce(url, dest);
      return;
    } catch (err) {
      lastErr = err;
      fs.rmSync(dest, { force: true });
      if (i < attempts) {
        const waitMs = 1000 * i;
        console.error(`ensure-gitleaks: download failed (${err}); retry ${i}/${attempts - 1} in ${waitMs}ms…`);
        await new Promise((r) => setTimeout(r, waitMs));
      }
    }
  }
  throw lastErr;
}

function sha256File(file) {
  const hash = createHash("sha256");
  hash.update(fs.readFileSync(file));
  return hash.digest("hex");
}

function extract(archivePath, binaryName) {
  fs.mkdirSync(destDir, { recursive: true });
  if (archivePath.endsWith(".zip")) {
    // Prefer tar (Windows 10+); fall back to PowerShell Expand-Archive.
    try {
      execFileSync("tar", ["-xf", archivePath, "-C", destDir, binaryName], { stdio: "pipe" });
    } catch {
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gitleaks-"));
      try {
        execFileSync(
          "powershell.exe",
          ["-NoProfile", "-Command", `Expand-Archive -LiteralPath '${archivePath}' -DestinationPath '${tmp}' -Force`],
          { stdio: "pipe" },
        );
        fs.copyFileSync(path.join(tmp, binaryName), path.join(destDir, binaryName));
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
  } else {
    execFileSync("tar", ["-xzf", archivePath, "-C", destDir, binaryName], { stdio: "pipe" });
  }
}

export function resolveGitleaksBin() {
  if (process.env.GITLEAKS_BIN && fs.existsSync(process.env.GITLEAKS_BIN)) {
    return path.resolve(process.env.GITLEAKS_BIN);
  }
  for (const name of ["gitleaks.exe", "gitleaks"]) {
    const candidate = path.join(destDir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  try {
    const which = process.platform === "win32" ? "where.exe" : "which";
    const found = execFileSync(which, ["gitleaks"], { encoding: "utf8" })
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    if (found && fs.existsSync(found)) return found;
  } catch {
    /* not on PATH */
  }
  return null;
}

export async function ensureGitleaks() {
  const existing = resolveGitleaksBin();
  if (existing) return existing;

  const key = platformKey();
  if (!key) {
    throw new Error(`ensure-gitleaks: unsupported platform ${process.platform}/${process.arch}`);
  }
  const meta = ARCHIVES[key];
  const url = `https://github.com/gitleaks/gitleaks/releases/download/v${VERSION}/${meta.file}`;
  const archivePath = path.join(os.tmpdir(), meta.file);

  console.error(`ensure-gitleaks: downloading ${meta.file}…`);
  await download(url, archivePath);
  const digest = sha256File(archivePath);
  if (digest !== meta.sha256) {
    fs.rmSync(archivePath, { force: true });
    throw new Error(`ensure-gitleaks: checksum mismatch for ${meta.file} (got ${digest})`);
  }
  extract(archivePath, meta.binary);
  fs.rmSync(archivePath, { force: true });

  const bin = path.join(destDir, meta.binary);
  if (process.platform !== "win32") {
    fs.chmodSync(bin, 0o755);
  }
  execFileSync(bin, ["version"], { stdio: "inherit" });
  return bin;
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  try {
    const bin = await ensureGitleaks();
    process.stdout.write(`${bin}\n`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
