#!/usr/bin/env node
/**
 * Gate CodeQL SARIF output (F-19).
 *
 * Fails when any result's rule has `security-severity` >= 7.0 (GitHub's "high" / "critical").
 * Fails closed: no SARIF files, unreadable SARIF, or zero runs is an error, not a pass.
 *
 * Usage: node scripts/check-sarif.mjs <sarif-file-or-directory>
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const HIGH = 7.0;
const target = process.argv[2] ?? "codeql-sarif";

function sarifFiles(p) {
  if (statSync(p).isFile()) return [p];
  return readdirSync(p)
    .filter((f) => f.endsWith(".sarif"))
    .map((f) => join(p, f));
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

let files;
try {
  files = sarifFiles(target);
} catch {
  fail(`check-sarif: cannot read ${target}`);
}
if (files.length === 0) fail(`check-sarif: no .sarif files in ${target}`);

const high = [];
let runs = 0;
let total = 0;

for (const file of files) {
  let sarif;
  try {
    sarif = JSON.parse(readFileSync(file, "utf8"));
  } catch {
    fail(`check-sarif: invalid JSON in ${file}`);
  }
  for (const run of sarif.runs ?? []) {
    runs += 1;
    const components = [run.tool?.driver, ...(run.tool?.extensions ?? [])];
    const byId = new Map();
    for (const c of components) for (const r of c?.rules ?? []) byId.set(r.id, r);

    for (const res of run.results ?? []) {
      total += 1;
      let rule = res.ruleId ? byId.get(res.ruleId) : undefined;
      if (!rule && res.rule?.index !== undefined) {
        const comp = components[(res.rule.toolComponent?.index ?? -1) + 1];
        rule = comp?.rules?.[res.rule.index];
      }
      const sev = Number(rule?.properties?.["security-severity"] ?? 0);
      if (sev >= HIGH) {
        const loc = res.locations?.[0]?.physicalLocation;
        high.push({
          rule: res.ruleId ?? rule?.id ?? "unknown",
          severity: sev,
          file: loc?.artifactLocation?.uri ?? "?",
          line: loc?.region?.startLine ?? 0,
        });
      }
    }
  }
}

if (runs === 0) fail("check-sarif: SARIF contains no runs");

if (high.length) {
  console.error(`check-sarif: ${high.length} high/critical finding(s) (security-severity >= ${HIGH}):`);
  for (const h of high) console.error(JSON.stringify(h));
  process.exit(1);
}

console.log(`ok: ${total} CodeQL result(s), none with security-severity >= ${HIGH}`);
