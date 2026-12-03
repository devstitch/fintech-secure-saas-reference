import "server-only";

/** Roles — docs/fintech/07 §1. Kept identical to the Prisma `Role` enum. */
export const ROLES = ["CUSTOMER", "SUPPORT", "FINANCE", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

/**
 * Action catalogue — one entry per row of the access matrix in docs/fintech/07 §2 (FJ4).
 * Unknown actions are denied. The matrix itself lives in ./fintech.ts.
 */
export const ACTIONS = [
  // Customer self-service
  "account:read-own",
  "checkout:create",
  "billing:portal",
  "subscription:reactivate",
  "kyc:start",
  // Customer data (own for customers; staff per matrix)
  "customer:lookup",
  "customer:read-identity",
  "billing:read-address",
  "subscription:read",
  "payment:read-status",
  "billing:view-display-card",
  "invoice:list-status",
  "invoice:list-amounts",
  "invoice:download",
  "kyc:read-status",
  // Money and lifecycle
  "subscription:cancel-at-period-end",
  "subscription:cancel-now",
  "refund:request",
  "refund:approve",
  "dispute:read",
  "export:reconciliation",
  // Operations and administration
  "webhook:read",
  "webhook:replay",
  "webhook:recover",
  "kyc:review",
  "user:manage",
  "access-review:export",
  "audit:read",
  "entitlement:override",
] as const;
export type Action = (typeof ACTIONS)[number];

/** The only user facts the policy needs — always taken from the server session. */
export interface PolicyUser {
  id: string;
  role: Role;
}

/** Resource facts loaded from the DB (never from the client). */
export interface PolicyResource {
  /** Owner of the account the resource belongs to (customer-own checks). */
  ownerUserId?: string;
}

/** Request context computed server-side for conditional rules. */
export interface PolicyCtx {
  /** refund:approve — the request being approved. */
  refund?: { requestedById: string; amountCents: number; dualApprovalThresholdCents: number };
  /** webhook:read — the event type being viewed (Finance sees financial types only). */
  webhookEventType?: string;
  /** audit:read — the audit action being viewed (Finance sees financial actions only). */
  auditAction?: string;
  /** user:manage — the user being changed (never yourself). */
  targetUserId?: string;
}
