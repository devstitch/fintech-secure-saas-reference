/**
 * AC-17 / H2 — fail if client static chunks look like they contain secrets
 * or non-public process.env reads.
 *
 * Usage:
 *   node scripts/check-bundle.mjs              # scans .next/static
 *   node scripts/check-bundle.mjs <dir>        # scan a fixture/temp dir (tests)
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const targetDir = path.resolve(root, process.argv[2] ?? path.join(".next", "static"));

/** @type {{ name: string, re: RegExp }[]} */
const patterns = [
  { name: "AWS_ACCESS_KEY", re: /AKIA[0-9A-Z]{16}/g },
  { name: "PEM_BEGIN", re: /-----BEGIN/g },
  { name: "DATABASE_URL", re: /DATABASE_URL/g },
  { name: "FIELD_ENCRYPTION_KEY", re: /FIELD_ENCRYPTION_KEY/g },
  // Credential-like assignments / query params — avoid Next polyfill false positives
  // (e.g. bare identifier mentions of "password=" inside vendor chunks).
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
  { name: "stripe_secret_key_value", re: /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{8,}/g },
  { name: "stripe_webhook_secret_value", re: /whsec_[A-Za-z0-9]{8,}/g },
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

if (!fs.existsSync(targetDir)) {
  console.error(`check:bundle failed: directory not found: ${targetDir}`);
  console.error("Run `npm run build` first, or pass a fixture directory.");
  process.exit(1);
}

const files = walkJsFiles(targetDir);
const hits = [];

for (const file of files) {
  const text = fs.readFileSync(file, "utf8");
  for (const { name, re } of patterns) {
    re.lastIndex = 0;
    if (re.test(text)) {
      hits.push({ file: path.relative(root, file), pattern: name });
    }
  }
}

if (hits.length) {
  console.error("check:bundle failed — secret-like or non-public env patterns in client JS:");
  for (const h of hits) {
    console.error(`  ${h.file}  [${h.pattern}]`);
  }
  process.exit(1);
}

console.log(`check:bundle ok — scanned ${files.length} JS file(s) under ${path.relative(root, targetDir) || targetDir}`);
process.exit(0);
