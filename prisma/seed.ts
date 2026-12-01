/**
 * `npm run db:seed` — synthetic users, accounts and plans (docs/fintech/14 §4). See seed-core.ts.
 *
 *   SEED_PASSWORD='<at least 12 chars>' npm run db:seed
 *
 * Refuses when NODE_ENV=production, when NODE_ENV is not development/test, or without
 * SEED_PASSWORD. Never prints the password.
 */
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { SEED_USERS, SeedRefusedError, runSeed } from "./seed-core";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const prisma = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL } } });
  try {
    const counts = await runSeed(prisma, {
      nodeEnv: process.env.NODE_ENV,
      password: process.env.SEED_PASSWORD,
    });
    console.log(`Seeded ${counts.users} users, ${counts.accounts} accounts, ${counts.plans} plans (synthetic).`);
    console.log(`Sign in with the SEED_PASSWORD you set: ${SEED_USERS.map((u) => u.email).join(", ")}`);
    console.log("Next: npm run stripe:sync-plans (needs an rk_test_ key in .env).");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  if (err instanceof SeedRefusedError) {
    console.error(`Seed refused: ${err.message}`);
  } else {
    console.error(`Seed failed: ${err instanceof Error ? err.name : "unknown error"}`);
  }
  process.exitCode = 1;
});
