/**
 * `npm run evidence:collect` — write SOC 2-style evidence (role matrix, access review, webhook
 * metrics, audit-chain status, reconciliation findings) to evidence-exports/<date>/ (git-ignored),
 * for the client's evidence store (ADR-005, docs/evidence/register.md). Prints file names only.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { getEnv } from "../src/server/config/env";
import { prisma } from "../src/server/db/prisma";
import { collectEvidence } from "../src/server/evidence/exporters";

if (existsSync(".env")) process.loadEnvFile(".env");

getEnv();
collectEvidence(path.join(process.cwd(), "evidence-exports"))
  .then((files) => console.log(JSON.stringify({ ok: true, files: files.map((f) => path.relative(process.cwd(), f)) }, null, 2)))
  .catch((err) => {
    console.error(`evidence:collect failed: ${err instanceof Error ? err.name : "error"}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
