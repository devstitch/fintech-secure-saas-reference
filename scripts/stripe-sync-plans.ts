/**
 * `npm run stripe:sync-plans` — creates/updates TEST-MODE Stripe Products/Prices from our Plan
 * table and stores each stripePriceId (docs/fintech/14 §4, FJ3). Safe to run repeatedly.
 *
 * Needs a real restricted TEST key (rk_test_…) in .env. The full config is validated first
 * (same boot checks as the server), and the script refuses unless STRIPE_MODE=test.
 * Prints plan codes and Stripe Price ids only — never keys.
 */
import { existsSync } from "node:fs";
import { getEnv } from "../src/server/config/env";
import { prisma } from "../src/server/db/prisma";
import { syncPlans } from "../src/server/payments/plan-sync";
import { getStripe } from "../src/server/payments/stripe-client";

if (existsSync(".env")) process.loadEnvFile(".env");

async function main() {
  const env = getEnv(); // throws ConfigError (variable names only) on a bad config
  const results = await syncPlans({ stripe: getStripe(), db: prisma, stripeMode: env.STRIPE_MODE });
  console.log(JSON.stringify({ ok: true, plans: results }, null, 2));
}

main()
  .catch((err) => {
    const name = err instanceof Error ? err.name : "Error";
    const message = err instanceof Error && name === "ConfigError" ? err.message : name;
    console.error(`stripe:sync-plans failed: ${message}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
