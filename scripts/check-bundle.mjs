/**
 * AC-17 / H2 / FH11-T3 (FT-28) — fail if client static chunks look like they contain
 * secrets, non-public process.env reads, or Luhn-valid card-shaped numbers.
 *
 * Usage:
 *   node scripts/check-bundle.mjs              # scans .next/static
 *   node scripts/check-bundle.mjs <dir>        # scan a fixture/temp dir (tests)
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const targetDir = path.resolve(root, process.argv[2] ?? path.join(".next", "static"));

/* eslint-disable security/detect-unsafe-regex -- bounded digit runs (max 19) */
const CARD_SHAPES =
  /(?<![\d])(?:\d{13,19}|\d{4}(?:[ -]\d{4}){2}[ -]\d{1,7}|\d{4}[ -]\d{6}[ -]\d{5})(?![\d])/g;
/* eslint-enable security/detect-unsafe-regex */

function luhnValid(digits) {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (dbl) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

/** @type {{ name: string, re: RegExp }[]} */
const patterns = [
  { name: "AWS_ACCESS_KEY", re: /AKIA[0-9A-Z]{16}/g },
  { name: "PEM_BEGIN", re: /-----BEGIN/g },
  { name: "DATABASE_URL", re: /DATABASE_URL/g },
  { name: "FIELD_ENCRYPTION_KEY", re: /FIELD_ENCRYPTION_KEY/g },
  // Credential-like assignments / query params — avoid Next polyfill false positives.
  { name: "password=", re: /(?:[?&]|["'`])password\s*=/gi },
  // process.env.FOO where FOO is not NEXT_PUBLIC_* (allow Next's own NODE_ENV / NEXT_RUNTIME).
  {
    name: "NON_PUBLIC_PROCESS_ENV",
    re: /process\.env\.(?!NEXT_PUBLIC_|NODE_ENV|NEXT_RUNTIME)[A-Za-z_][A-Za-z0-9_]*/g,
  },
  // FinTech (P2, docs/fintech/09 §1): Stripe secrets and key material never ship in client JS.
  { name: "STRIPE_SECRET_KEY", re: /STRIPE_SECRET_KEY/g },
  { name: "STRIPE_WEBHOOK_SECRET", re: /STRIPE_WEBHOOK_SECRET/g },
  { name: "KYC_WEBHOOK_SECRET", re: /KYC_WEBHOOK_SECRET/g },
  {
    name: "stripe_secret_key_value",
    re: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}\b/g,
  },
  {
    name: "stripe_webhook_secret_value",
    re: /\bwhsec_[A-Za-z0-9]{8,}\b/g,
  },
  // NPI canary used by the leakage scans (docs/fintech/16 fixtures).
  { name: "NPI-CANARY", re: /NPI-CANARY/g },
];

function walkJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJsFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith(".js")) out.push(full);
  }
  return out;
}

function findLuhnHits(text) {
  const hits = [];
  for (const m of text.matchAll(CARD_SHAPES)) {
    const digits = m[0].replace(/[ -]/g, "");
    if (!luhnValid(digits)) continue;
    hits.push(`len${digits.length} ${digits.slice(0, 2)}…${digits.slice(-2)}`);
  }
  return hits;
}

if (!fs.existsSync(targetDir)) {
  console.error(`check:bundle failed: directory not found: ${targetDir}`);
  console.error("Run `npm run build` first, or pass a fixture directory.");
  process.exit(1);
}

const files = walkJsFiles(targetDir);
const hits = [];

for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  const rel = path.relative(root, file);
  for (const { name, re } of patterns) {
    re.lastIndex = 0;
    if (re.test(text)) {
      hits.push({ file: rel, pattern: name });
    }
  }
  for (const fingerprint of findLuhnHits(text)) {
    hits.push({ file: rel, pattern: `LUHN_CARD ${fingerprint}` });
  }
}

if (hits.length) {
  console.error("check:bundle failed — secret-like, non-public env, or Luhn card patterns in client JS:");
  for (const h of hits) {
    console.error(`  ${h.file}  [${h.pattern}]`);
  }
  process.exit(1);
}

console.log(
  `check:bundle ok — scanned ${files.length} JS file(s) under ${path.relative(root, targetDir) || targetDir}`,
);
process.exit(0);
