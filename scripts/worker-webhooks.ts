/**
 * `npm run worker:webhooks` — one-shot drain of the webhook inbox and the outbox (ops / local use).
 * Normal operation processes inside the Next.js server (ADR-006: after() + poller); this CLI is NOT
 * a second service. Prints counts only.
 */
import { existsSync } from "node:fs";
import { getEnv } from "../src/server/config/env";
import { prisma } from "../src/server/db/prisma";
import { drainOutbox } from "../src/server/notifications/outbox";
import { processOnce } from "../src/server/webhooks/processor";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  getEnv(); // same boot checks as the server
  const events = await processOnce({ maxEvents: 1000 });
  const outbox = await drainOutbox(1000);
  console.log(JSON.stringify({ ok: true, events, outbox }));
}

main()
  .catch((err) => {
    console.error(`worker:webhooks failed: ${err instanceof Error ? err.name : "error"}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
