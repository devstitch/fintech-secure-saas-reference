/**
 * Walk the audit hash chain and print the first broken event id (docs/fintech/08 §3, FT-25).
 *
 *   npm run audit:verify
 *
 * Runs as the migrator role (read-only use). Exit code 1 when the chain is broken.
 */
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { verifyAuditChain } from "../src/server/audit/verify";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL ?? process.env.DATABASE_URL } },
  });

  try {
    const result = await verifyAuditChain(prisma);
    const out = JSON.stringify(result, null, 2);
    if (result.ok) {
      console.log(out);
      return;
    }
    console.error(out);
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  // Never print connection strings or row contents.
  console.error(err instanceof Error ? err.name : "audit verify failed");
  process.exitCode = 1;
});
