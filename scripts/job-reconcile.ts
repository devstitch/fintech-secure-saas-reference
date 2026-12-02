/** `npm run job:reconcile` — run the daily reconciliation (entitlement vs Stripe) once (FJ13). Prints counts only. */
import { existsSync } from "node:fs";
import { getEnv } from "../src/server/config/env";
import { prisma } from "../src/server/db/prisma";
import { runReconciliation } from "../src/server/jobs/reconciliation";

if (existsSync(".env")) process.loadEnvFile(".env");

getEnv();
runReconciliation()
  .then((r) => console.log(JSON.stringify({ ok: true, ...r })))
  .catch((err) => {
    console.error(`job:reconcile failed: ${err instanceof Error ? err.name : "error"}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
