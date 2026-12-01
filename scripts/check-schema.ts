/**
 * `npm run check:schema` — FT-04 schema guard against the live database (CI runs it after
 * migrations). Exit 1 if any column could hold card data or a raw payload.
 */
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { checkSchema } from "../src/server/db/schema-guard";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const prisma = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL ?? process.env.DATABASE_URL } },
  });
  try {
    const { columns, violations } = await checkSchema(prisma);
    if (violations.length) {
      console.error(JSON.stringify({ ok: false, columns, violations }, null, 2));
      process.exitCode = 1;
      return;
    }
    console.log(JSON.stringify({ ok: true, columns, violations: 0 }));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.name : "schema check failed");
  process.exitCode = 1;
});
