/**
 * Remove J1 boundary-test fixtures that can be left on disk if a test is
 * interrupted or overlaps with `next build` (J1-T2 / J1-T3 write under src/).
 *
 * When `.j1-boundary.lock` is present (J1-T3 mid-flight), wait so a parallel
 * `npm run build` does not compile the probe files.
 */
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const lockPath = path.join(root, ".j1-boundary.lock");
const componentsDir = path.join(root, "src", "components");
const pagePath = path.join(root, "src", "app", "page.tsx");

const CANONICAL_PAGE = `// Placeholder home page from FJ1. The UI workstream (FH1/FH2) replaces it with the pricing shell.
export default function HomePage() {
  return (
    <main>
      <h1>FinTech Secure SaaS</h1>
      <p>Stripe test mode only. Synthetic data only.</p>
    </main>
  );
}
`;

const waitMs = Number(process.env.J1_LOCK_WAIT_MS ?? 300_000);
const pollMs = 500;
const deadline = Date.now() + waitMs;

function sleepSync(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    /* poll lock */
  }
}

while (fs.existsSync(lockPath) && Date.now() < deadline) {
  sleepSync(pollMs);
}

if (fs.existsSync(lockPath)) {
  console.error(
    "clean-j1-fixtures: timed out waiting for .j1-boundary.lock (J1-T3 still running?). Retry after unit tests finish.",
  );
  process.exit(1);
}

let removed = 0;

if (fs.existsSync(componentsDir)) {
  for (const name of fs.readdirSync(componentsDir)) {
    if (!/^_j1_.*\.(tsx|ts|jsx|js)$/.test(name)) continue;
    fs.unlinkSync(path.join(componentsDir, name));
    removed += 1;
    console.log(`clean-j1-fixtures: removed src/components/${name}`);
  }
}

if (fs.existsSync(pagePath)) {
  const page = fs.readFileSync(pagePath, "utf8");
  if (page.includes("_j1_t3_client") || /_j1_/.test(page)) {
    fs.writeFileSync(pagePath, CANONICAL_PAGE, "utf8");
    console.log("clean-j1-fixtures: restored src/app/page.tsx");
  }
}

if (removed === 0) {
  console.log("clean-j1-fixtures: ok");
}
