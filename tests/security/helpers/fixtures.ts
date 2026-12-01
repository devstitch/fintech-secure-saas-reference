import { afterAll, beforeAll, beforeEach } from "vitest";
import { PrismaClient, type User } from "@prisma/client";
import { resetRateLimits } from "@/server/http/rate-limit";
import { applyTestEnv } from "../../helpers/test-env";
import { ORIGIN, ensureUser, loginAs } from "../../helpers/auth";

applyTestEnv();

/** NPI canary for leakage scans (docs/fintech/16 fixtures). Synthetic only. */
export const NPI_CANARY_NAME = "NPI-CANARY-NAME";
export { ORIGIN, loginAs };

/**
 * FT fixture personas (docs/fintech/16): CU-A, CU-B, CU-C, SUP-1, FIN-1, FIN-2, ADM-1.
 * FJ1 creates the users only; accounts, subscriptions and invoices arrive with FJ3.
 * Audit rows are never deleted (append-only + hash chain); tests filter by actor/resource.
 */
export type FixtureUsers = {
  customerA: User;
  customerB: User;
  customerC: User;
  support1: User;
  finance1: User;
  finance2: User;
  admin1: User;
};

export function createSecurityPrisma(): PrismaClient {
  return new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL ?? process.env.DATABASE_URL } },
  });
}

export async function seedFixtureUsers(prisma: PrismaClient): Promise<FixtureUsers> {
  const u = async (email: string, role: "CUSTOMER" | "SUPPORT" | "FINANCE" | "ADMIN") =>
    (await ensureUser(prisma, { email, role })).user;
  return {
    customerA: await u("cu-a@sec.example.test", "CUSTOMER"),
    customerB: await u("cu-b@sec.example.test", "CUSTOMER"),
    customerC: await u("cu-c@sec.example.test", "CUSTOMER"),
    support1: await u("sup-1@sec.example.test", "SUPPORT"),
    finance1: await u("fin-1@sec.example.test", "FINANCE"),
    finance2: await u("fin-2@sec.example.test", "FINANCE"),
    admin1: await u("adm-1@sec.example.test", "ADMIN"),
  };
}

/** Registers vitest hooks and returns a handle filled in beforeAll. */
export function setupSecurityFixtures(): { prisma: PrismaClient; users: FixtureUsers } {
  const fx = { prisma: createSecurityPrisma(), users: {} as FixtureUsers };
  beforeAll(async () => {
    fx.users = await seedFixtureUsers(fx.prisma);
    // Re-activate in case a previous run deactivated someone.
    await fx.prisma.user.updateMany({
      where: { email: { endsWith: "@sec.example.test" } },
      data: { isActive: true },
    });
  });
  afterAll(async () => {
    await fx.prisma.$disconnect();
  });
  beforeEach(() => {
    resetRateLimits();
  });
  return fx;
}

export { createTestLogger as captureLogs } from "@/server/logging";
