/**
 * FH11 screenshot policy (docs/fintech/02 §5, FT-28).
 *
 * Rules:
 * 1. No screenshot / evidence image directories may be committed outside docs/qa/evidence.
 * 2. Files under docs/qa/evidence must not contain non-synthetic markers
 *    (live Stripe keys, real-looking PANs that are not documented Stripe test cards,
 *    or NPI canaries that imply production data).
 *
 * Usage:
 *   node scripts/check-screenshots.mjs
 *   node scripts/check-screenshots.mjs <repo-root>
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");
const ALLOWED_PREFIX = "docs/qa/evidence/";
const FORBIDDEN_DIR_NAMES = new Set([
  "screenshots",
  "screenshot",
  "screen-shots",
  "playwright-report",
  "test-results",
]);

const SECRET = /\b((?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,})\b/g;
/* eslint-disable security/detect-unsafe-regex -- bounded digit runs (max 19) */
const CARD_SHAPES =
  /(?<![\d])(?:\d{13,19}|\d{4}(?:[ -]\d{4}){2}[ -]\d{1,7}|\d{4}[ -]\d{6}[ -]\d{5})(?![\d])/g;
/* eslint-enable security/detect-unsafe-regex */
const NON_SYNTHETIC = [
  /NPI-CANARY/i,
  /\bproduction customer\b/i,
  /\blive mode\b/i,
  /\b(?:visa|mastercard|amex)\s*••••\s*\d{4}\b/i,
];

const STRIPE_TEST_CARDS = new Set(
  [
    "4242_4242_4242_4242",
    "4000_0566_5566_5556",
    "5555_5555_5555_4444",
    "4000_0000_0000_0002",
    "4000_0000_0000_9995",
  ].map((n) => n.replaceAll("_", "")),
);

function luhn(d) {
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = d.length - 1; i >= 0; i -= 1) {
    let n = d.charCodeAt(i) - 48;
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

function listTracked() {
  if (process.argv[2]) {
    const out = [];
    const walk = (d) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name === "node_modules" || e.name === ".git") continue;
        const full = path.join(d, e.name);
        if (e.isDirectory()) walk(full);
        else out.push(path.relative(root, full).split(path.sep).join("/"));
      }
    };
    walk(root);
    return out;
  }
  try {
    return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" })
      .split("\0")
      .filter(Boolean);
  } catch {
    return [];
  }
}

const problems = [];
const files = listTracked();

for (const rel of files) {
  const parts = rel.split("/");
  const inAllowed = rel.startsWith(ALLOWED_PREFIX);

  for (const part of parts.slice(0, -1)) {
    if (FORBIDDEN_DIR_NAMES.has(part.toLowerCase()) && !inAllowed) {
      problems.push(`${rel}: screenshot directory outside ${ALLOWED_PREFIX}`);
      break;
    }
  }

  // Image-like evidence accidentally committed under /public or /tests
  if (
    !inAllowed &&
    /\.(png|jpe?g|webp|gif)$/i.test(rel) &&
    /(screen.?shot|evidence|capture)/i.test(rel)
  ) {
    problems.push(`${rel}: screenshot/evidence image outside ${ALLOWED_PREFIX}`);
  }

  if (!inAllowed) continue;
  if (/\.(png|jpe?g|gif|webp|pdf|zip)$/i.test(rel)) continue;

  let text = "";
  try {
    text = fs.readFileSync(path.join(root, rel), "utf8");
  } catch {
    continue;
  }

  for (const m of text.matchAll(SECRET)) {
    if (/_x+$/.test(m[1])) continue;
    problems.push(`${rel}: non-synthetic stripe-secret marker`);
  }
  for (const m of text.matchAll(CARD_SHAPES)) {
    const digits = m[0].replace(/[ -]/g, "");
    if (!luhn(digits)) continue;
    if (STRIPE_TEST_CARDS.has(digits)) continue;
    problems.push(`${rel}: non-synthetic card-shaped number`);
  }
  for (const re of NON_SYNTHETIC) {
    if (re.test(text)) {
      problems.push(`${rel}: non-synthetic marker (${re})`);
    }
  }
}

if (problems.length) {
  console.error(`check:screenshots found ${problems.length} problem(s):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}

console.log(
  `check:screenshots ok — tracked files scanned; evidence only under ${ALLOWED_PREFIX}`,
);
process.exit(0);
