import "server-only";

/** Roles — docs/fintech/07 §1. Kept identical to the Prisma `Role` enum. */
export const ROLES = ["CUSTOMER", "SUPPORT", "FINANCE", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

/**
 * Action catalogue. FJ1 ships the platform actions only; FJ4 adds the full FinTech matrix
 * from docs/fintech/07 §2 (billing, support, finance, admin, kyc). Unknown actions are denied.
 */
export const ACTIONS = ["audit:read", "user:manage"] as const;
export type Action = (typeof ACTIONS)[number];

/** The only user facts the policy needs — always taken from the server session. */
export interface PolicyUser {
  id: string;
  role: Role;
}
