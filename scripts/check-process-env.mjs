/**
 * J3-T9: process.env may only be read in src/server/config/env.ts
 * (plus next.config / test setup files).
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const allow = new Set([
  path.normalize("src/server/config/env.ts"),
  // H2 / UI: only public NEXT_PUBLIC_* reads (validated in this module).
  path.normalize("src/client/config.ts"),
  // Edge middleware runtime mode: NODE_ENV only, read literally (frontend review F-08).
  path.normalize("src/shared/security/runtime-mode.ts"),
  // Next.js boot hook: NEXT_RUNTIME / NEXT_PHASE only (framework flags, no secrets) — FJ2.
  path.normalize("src/instrumentation.ts"),
  path.normalize("next.config.ts"),
  path.normalize("playwright.config.ts"),
  path.normalize("vitest.config.ts"),
  // Prisma CLI seed runs outside the Next request path; reads NODE_ENV / DATABASE_* only.
  path.normalize("prisma/seed.ts"),
]);
// scripts/ already allowlisted via allowDirPrefixes

const allowDirPrefixes = [
  path.normalize("tests/"),
  path.normalize("scripts/"),
];

const allowFiles = new Set([
  path.normalize("eslint.config.mjs"),
]);
function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const offenders = [];
for (const file of walk(root)) {
  const rel = path.normalize(path.relative(root, file));
  if (allow.has(rel) || allowFiles.has(rel)) continue;
  if (allowDirPrefixes.some((p) => rel.startsWith(p))) continue;
  const text = fs.readFileSync(file, "utf8");
  // Match real reads, ignore comments that merely mention process.env.
  const withoutComments = text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  if (/\bprocess\.env\b/.test(withoutComments)) {
    offenders.push(rel);
  }
}

if (offenders.length) {
  console.error("J3-T9 process.env used outside allowlist:");
  for (const o of offenders) console.error(`  - ${o}`);
  process.exit(1);
}

console.log("J3-T9 ok: process.env confined to allowlisted files");
