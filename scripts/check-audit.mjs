#!/usr/bin/env node
/**
 * Gate npm audit for CI (AC-20, F-17).
 *
 * Every high/critical advisory fails unless its GHSA ID is in ALLOW below with a reason and an
 * expiry date. Expired entries fail too, so an exception cannot outlive its review date.
 * Planted packages used as red-run evidence are never allowlisted.
 *
 * Usage: node scripts/check-audit.mjs <npm-audit.json> [--now=YYYY-MM-DD]
 */
import { readFileSync } from "node:fs";

/**
 * Inherited from the SecureFlow platform repo (FJ1). These exceptions were reviewed for that
 * repo; they need architecture-review re-approval for FinTech Secure SaaS in the FJ1 PR.
 * @type {{ id: string; pkg: string; reason: string; expires: string }[]}
 */
export const ALLOW = [
  {
    id: "GHSA-mrhx-c7xc-m3w5",
    pkg: "zod",
    reason:
      "Memory exhaustion on oversized constrained collections; fix needs Zod 4 (breaking). " +
      "Mitigated: withApi caps JSON bodies at 100 KB before parsing.",
    expires: "2026-12-31",
  },
  {
    id: "GHSA-ggr8-5vv4-36mx",
    pkg: "deepmerge-ts (via prisma CLI @prisma/config)",
    reason:
      "Stack exhaustion on recursive graphs; only reached by Prisma CLI config loading on " +
      "trusted repo files, not request data. Fix needs Prisma 7 (breaking).",
    expires: "2026-12-31",
  },
  {
    // Approved for the platform repo (FH-23, 2026-11-27). Removed by the Prisma 7 upgrade.
    id: "GHSA-7589-6fvf-x4pw",
    pkg: "effect (via prisma CLI @prisma/config)",
    reason:
      "ReDoS in Effect Schema.TemplateLiteral; Effect runs only " +
      "when the Prisma CLI loads its config from trusted repo files, never on request data. " +
      "Fix needs Prisma 7 (breaking).",
    expires: "2026-12-31",
  },
];

const BLOCKING = new Set(["high", "critical"]);

const args = process.argv.slice(2);
const path = args.find((a) => !a.startsWith("--")) ?? "audit.json";
const nowArg = args.find((a) => a.startsWith("--now="))?.slice("--now=".length);
const today = nowArg ?? new Date().toISOString().slice(0, 10);

const ghsaOf = (url) => (typeof url === "string" ? url.split("/").pop() : undefined);

const report = JSON.parse(readFileSync(path, "utf8"));
const vulns = report.vulnerabilities ?? {};
const allowById = new Map(ALLOW.map((a) => [a.id, a]));
const bad = [];
const used = new Set();

for (const [name, v] of Object.entries(vulns)) {
  // Advisory objects only; string entries point at another package that is checked itself.
  const advisories = (Array.isArray(v.via) ? v.via : []).filter((x) => typeof x === "object");
  for (const adv of advisories) {
    if (!BLOCKING.has(adv.severity)) continue;
    const id = ghsaOf(adv.url) ?? `advisory-${adv.source ?? "unknown"}`;
    const allow = allowById.get(id);
    if (!allow) {
      bad.push({ name, id, severity: adv.severity, problem: "not allowlisted" });
    } else if (allow.expires < today) {
      used.add(id);
      bad.push({ name, id, severity: adv.severity, problem: `allowlist expired ${allow.expires}` });
    } else {
      used.add(id);
    }
  }
}

for (const a of ALLOW) {
  if (!used.has(a.id)) console.warn(`note: allowlist entry ${a.id} (${a.pkg}) matched nothing; remove it`);
}

if (bad.length) {
  console.error("npm audit high/critical findings outside the GHSA allowlist:");
  for (const b of bad) console.error(JSON.stringify(b));
  console.error("Fix the dependency, or add the GHSA ID to ALLOW in scripts/check-audit.mjs with a reason and expiry.");
  process.exit(1);
}

console.log(`ok: npm audit high/critical all allowlisted (${used.size} GHSA ID(s), checked ${today})`);
