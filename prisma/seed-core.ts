/**
 * Synthetic seed (docs/fintech/14 §4, docs/fintech/16 fixtures, FJ3 build step 5).
 *
 * Personas: CU-A (active), CU-B (past_due → GRACE), CU-C (cancelled), SUP-1, FIN-1, FIN-2, ADM-1.
 * Plans: starter, pro. Every email is @example.test; the password comes from SEED_PASSWORD.
 *
 * Our DB only: no Stripe objects are created here. Plans get their Stripe Price from
 * `npm run stripe:sync-plans`; customers get Stripe customers/subscriptions through the real
 * checkout flow (FJ6+), so no fake cus_/sub_ ids ever sit in the database.
 * Idempotent: re-running updates the same rows (upsert by email / plan code).
 */
import type { Entitlement, PrismaClient, Role } from "@prisma/client";
import { hashPassword } from "../src/server/auth/password";

export class SeedRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SeedRefusedError";
  }
}

type SeedUser = {
  key: string;
  email: string;
  role: Role;
  displayName: string;
  account?: { legalName: string; entitlement: Entitlement; graceDays?: number };
};

export const SEED_USERS: readonly SeedUser[] = [
  { key: "CU-A", email: "cu-a@example.test", role: "CUSTOMER", displayName: "CU-A",
    account: { legalName: "CU-A Synthetic Customer", entitlement: "ACTIVE" } },
  { key: "CU-B", email: "cu-b@example.test", role: "CUSTOMER", displayName: "CU-B",
    account: { legalName: "CU-B Synthetic Customer", entitlement: "GRACE", graceDays: 7 } },
  { key: "CU-C", email: "cu-c@example.test", role: "CUSTOMER", displayName: "CU-C",
    account: { legalName: "CU-C Synthetic Customer", entitlement: "CANCELLED" } },
  { key: "SUP-1", email: "sup-1@example.test", role: "SUPPORT", displayName: "SUP-1" },
  { key: "FIN-1", email: "fin-1@example.test", role: "FINANCE", displayName: "FIN-1" },
  { key: "FIN-2", email: "fin-2@example.test", role: "FINANCE", displayName: "FIN-2" },
  { key: "ADM-1", email: "adm-1@example.test", role: "ADMIN", displayName: "ADM-1" },
];

export const SEED_PLANS = [
  { code: "starter", name: "Starter", amountCents: 1900, currency: "usd", interval: "month" },
  { code: "pro", name: "Pro", amountCents: 4900, currency: "usd", interval: "month" },
] as const;

const SYNTHETIC_EMAIL = /^[a-z0-9.+-]+@example\.test$/;

/** Refuse anywhere but development/test, without a password, or with non-synthetic data. */
export function assertSeedAllowed(input: { nodeEnv: string | undefined; password: string | undefined }): string {
  if (input.nodeEnv === "production") {
    throw new SeedRefusedError("seed never runs when NODE_ENV=production");
  }
  if (input.nodeEnv !== "development" && input.nodeEnv !== "test") {
    throw new SeedRefusedError('NODE_ENV must be "development" or "test"');
  }
  if (!input.password || input.password.length < 12) {
    throw new SeedRefusedError("SEED_PASSWORD must be set (min 12 characters)");
  }
  for (const u of SEED_USERS) {
    if (!SYNTHETIC_EMAIL.test(u.email)) {
      throw new SeedRefusedError(`non-synthetic seed email for ${u.key}`);
    }
  }
  return input.password;
}

export async function runSeed(
  db: PrismaClient,
  opts: { nodeEnv: string | undefined; password: string | undefined; now?: Date },
): Promise<{ users: number; accounts: number; plans: number }> {
  const password = assertSeedAllowed(opts);
  const now = opts.now ?? new Date();
  const passwordHash = await hashPassword(password);
  let accounts = 0;

  for (const plan of SEED_PLANS) {
    // stripePriceId is never touched here: stripe:sync-plans owns it.
    await db.plan.upsert({
      where: { code: plan.code },
      create: { ...plan },
      update: { name: plan.name, amountCents: plan.amountCents, currency: plan.currency, interval: plan.interval, active: true },
    });
  }

  for (const u of SEED_USERS) {
    const user = await db.user.upsert({
      where: { email: u.email },
      create: { email: u.email, role: u.role, displayName: u.displayName, passwordHash },
      update: { role: u.role, displayName: u.displayName, passwordHash, isActive: true },
    });
    if (u.account) {
      const graceUntil = u.account.graceDays
        ? new Date(now.getTime() + u.account.graceDays * 24 * 60 * 60 * 1000)
        : null;
      await db.account.upsert({
        where: { ownerUserId: user.id },
        create: { ownerUserId: user.id, legalName: u.account.legalName, entitlement: u.account.entitlement, graceUntil },
        update: { legalName: u.account.legalName, entitlement: u.account.entitlement, graceUntil },
      });
      accounts += 1;
    }
  }
  return { users: SEED_USERS.length, accounts, plans: SEED_PLANS.length };
}
