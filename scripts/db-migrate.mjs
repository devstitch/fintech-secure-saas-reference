#!/usr/bin/env node
/**
 * `npm run db:migrate` — apply Prisma migrations as the migrator role (M-18).
 *
 * The app's DATABASE_URL is the least-privilege sf_app role, which cannot create tables
 * (docs/06 §6 DB grants). Migrations must run as sf_migrator, so this script runs
 * `prisma migrate deploy` with DATABASE_URL replaced by DATABASE_MIGRATOR_URL.
 * Reads .env when present; variables already set in the environment win (CI).
 * Never prints the URL (it contains a password).
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

const migratorUrl = process.env.DATABASE_MIGRATOR_URL;
if (!migratorUrl) {
  console.error("db:migrate: DATABASE_MIGRATOR_URL is not set (copy .env.example to .env first).");
  process.exit(1);
}
if (!/^postgres(ql)?:\/\/sf_migrator[:@]/.test(migratorUrl)) {
  console.error("db:migrate: DATABASE_MIGRATOR_URL must connect as the sf_migrator role.");
  process.exit(1);
}

const result = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, DATABASE_URL: migratorUrl },
});
process.exit(result.status ?? 1);
