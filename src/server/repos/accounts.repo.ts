import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "@/server/db/prisma";

/**
 * Everything any role's billing view may need, loaded once. The role DTOs
 * (src/server/dto/billing.ts) decide what leaves the server — never return this shape directly.
 */
export const ACCOUNT_VIEW_INCLUDE = {
  owner: { select: { id: true, email: true } },
  subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } },
  paymentMethodDisplay: true,
  invoices: { orderBy: { createdAt: "desc" }, take: 24 },
  kycChecks: { orderBy: { createdAt: "desc" }, take: 1 },
} as const satisfies Prisma.AccountInclude;

export type AccountView = Prisma.AccountGetPayload<{ include: typeof ACCOUNT_VIEW_INCLUDE }>;

export function findAccountViewByOwner(ownerUserId: string): Promise<AccountView | null> {
  return prisma.account.findUnique({ where: { ownerUserId }, include: ACCOUNT_VIEW_INCLUDE });
}

export function findAccountViewById(id: string): Promise<AccountView | null> {
  return prisma.account.findUnique({ where: { id }, include: ACCOUNT_VIEW_INCLUDE });
}
