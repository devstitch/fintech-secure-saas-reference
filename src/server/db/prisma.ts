import "server-only";

import { PrismaClient } from "@prisma/client";
import { getEnv } from "@/server/config/env";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function getClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    const env = getEnv();
    globalForPrisma.prisma = new PrismaClient({
      datasources: { db: { url: env.DATABASE_URL } },
      log: env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
  }
  return globalForPrisma.prisma;
}

/**
 * Prisma client, connecting as the least-privilege sf_app role (DATABASE_URL): no UPDATE/DELETE
 * on AuditEvent (FT-25). Created on first use, never at import time, so `next build` needs no
 * database URL or secrets (FJ2). Safe for Next.js hot reload (global singleton).
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const target = getClient();
    const value = Reflect.get(target, property, target) as unknown;
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(target) : value;
  },
});
