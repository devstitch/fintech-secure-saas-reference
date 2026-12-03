#!/usr/bin/env node
/**
 * `npm run check:repo` — FT-28 repo scan (docs/fintech/16, docs/fintech/02 §5).
 * Fails on:
 *  - a Luhn-valid card-shaped number in any tracked text file, EXCEPT documented Stripe test card
 *    numbers inside documentation and tests (docs/**, README.md, CLAUDE.md, SECURITY.md, tests/**);
 *  - a real-looking Stripe secret key or webhook secret anywhere (all-"x" dummies are allowed).
 * Usage: node scripts/check-repo.mjs [dir]   (no dir = files tracked by git)
 * Prints file:line, the rule and a masked fingerprint — never the value.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// eslint-disable-next-line security/detect-unsafe-regex -- bounded repetition counts on short lines of repo files
const CARD_SHAPES = /(?<![\d])(?:\d{13,19}|\d{4}(?:[ -]\d{4}){2}[ -]\d{1,7}|\d{4}[ -]\d{6}[ -]\d{5})(?![\d])/g;
const SECRET = /\b((?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}|whsec_[A-Za-z0-9]{8,})\b/g;
/**
 * Stripe's documented test card numbers (https://docs.stripe.com/testing).
 * Written with "_" between groups so this list never matches the scanner's own card pattern;
 * the underscores are removed when the set is built.
 */
const STRIPE_TEST_CARDS = new Set(
  [
    "4242_4242_4242_4242", "4000_0566_5566_5556", "5555_5555_5555_4444", "2223_0031_2200_3222",
    "5200_8282_8282_8210", "5105_1051_0510_5100", "3782_8224_6310_005", "3714_4963_5398_431",
    "6011_1111_1111_1117", "3056_9300_0902_0004", "3622_7206_2716_67", "3566_0020_2036_0505",
    "6200_0000_0000_0005", "4000_0000_0000_0002", "4000_0000_0000_9995", "4000_0000_0000_9987",
    "4000_0000_0000_9979", "4000_0000_0000_0069", "4000_0000_0000_0127", "4000_0000_0000_0119",
    "4000_0025_0000_3155", "4000_0027_6000_3184", "4000_0000_0000_0341", "4000_0000_0000_3220",
    "4000_0000_0000_0077",
  ].map((n) => n.replaceAll("_", "")),
);
/** Stripe test PANs may appear in docs and in tests that assert they never leave the origin. */
const TEST_CARD_OK = /^(docs\/.*|README\.md|CLAUDE\.md|SECURITY\.md|tests\/.*)$/;
const SKIP = /\.(png|jpe?g|gif|ico|woff2?|ttf|pdf|zip|lock)$|^package-lock\.json$/;

function luhn(d) {
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = d.length - 1; i >= 0; i--) {
    let n = d.charCodeAt(i) - 48;
    if (dbl) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

const root = path.resolve(process.argv[2] ?? ".");
function listFiles() {
  if (!process.argv[2]) return execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" }).split("\0").filter(Boolean);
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

const problems = [];
for (const rel of listFiles()) {
  if (SKIP.test(rel)) continue;
  const text = fs.readFileSync(path.join(root, rel), "utf8");
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const m of line.matchAll(CARD_SHAPES)) {
      const digits = m[0].replace(/[ -]/g, "");
      if (!luhn(digits)) continue;
      if (STRIPE_TEST_CARDS.has(digits) && TEST_CARD_OK.test(rel)) continue;
      problems.push(`${rel}:${i + 1} card-number len${digits.length} ${digits.slice(0, 2)}…${digits.slice(-2)}`);
    }
    for (const m of line.matchAll(SECRET)) {
      if (/_x+$/.test(m[1])) continue; // obvious all-x dummy
      problems.push(`${rel}:${i + 1} stripe-secret ${m[1].slice(0, 8)}…`);
    }
  });
}

if (problems.length) {
  console.error(`check:repo found ${problems.length} problem(s):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log("check:repo ok — no card numbers (outside documented Stripe test numbers in docs/tests) and no Stripe secrets");
