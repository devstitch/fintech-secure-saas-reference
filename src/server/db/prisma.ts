import "server-only";

import { PrismaClient } from "@prisma/client";
import { getEnv } from "@/server/config/env";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const env = getEnv();
  return new PrismaClient({
    datasources: { db: { url: env.DATABASE_URL } },
    log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

/**
 * Singleton Prisma client (safe for Next.js hot reload). Connects as the least-privilege
 * sf_app role (DATABASE_URL): no UPDATE/DELETE on AuditEvent (FT-25).
 */
export const prisma: PrismaClient = globalForPrisma.prisma ?? createClient();

globalForPrisma.prisma = prisma;
