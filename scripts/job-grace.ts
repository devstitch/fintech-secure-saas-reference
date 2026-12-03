/** `npm run job:grace` — run the GRACE to SUSPENDED job once (docs/fintech/05 §5). Prints counts only. */
import { existsSync } from "node:fs";
import { getEnv } from "../src/server/config/env";
import { prisma } from "../src/server/db/prisma";
import { runGraceJob } from "../src/server/jobs/grace";

if (existsSync(".env")) process.loadEnvFile(".env");

getEnv();
runGraceJob()
  .then((r) => console.log(JSON.stringify({ ok: true, ...r })))
  .catch((err) => {
    console.error(`job:grace failed: ${err instanceof Error ? err.name : "error"}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
