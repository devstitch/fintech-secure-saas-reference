import "server-only";

import type { Action, PolicyCtx, PolicyResource, PolicyUser, Role } from "./types";

/**
 * THE access rules of the product (FJ4) — docs/fintech/07 §2, one row per action.
 * Pure: no DB, no I/O. Deny by default: an action missing here, or a role missing from a row,
 * is refused. Field-level differences (e.g. Support sees brand+last4 only, invoice status only)
 * are enforced by the role DTOs in src/server/dto/billing.ts, not here.
 *
 *   true   → allowed for the role
 *   "own"  → allowed only on a resource owned by the caller (customers)
 *   "cond" → allowed subject to the contextual rule for that action (see below)
 */
type Grant = true | "own" | "cond";
type Row = Partial<Record<Role, Grant>>;

export const ACCESS_MATRIX = {
  "account:read-own": { CUSTOMER: "own" },
  "checkout:create": { CUSTOMER: "own" },
  "billing:portal": { CUSTOMER: "own" },
  "subscription:reactivate": { CUSTOMER: "own" },
  "kyc:start": { CUSTOMER: "own" },

  "customer:lookup": { SUPPORT: true, FINANCE: true, ADMIN: true },
  "customer:read-identity": { CUSTOMER: "own", SUPPORT: true, FINANCE: true, ADMIN: true },
  "billing:read-address": { CUSTOMER: "own", FINANCE: true },
  "subscription:read": { CUSTOMER: "own", SUPPORT: true, FINANCE: true, ADMIN: true },
  "payment:read-status": { CUSTOMER: "own", SUPPORT: true, FINANCE: true },
  "billing:view-display-card": { CUSTOMER: "own", SUPPORT: true, FINANCE: true },
  "invoice:list-status": { CUSTOMER: "own", SUPPORT: true, FINANCE: true },
  "invoice:list-amounts": { CUSTOMER: "own", FINANCE: true },
  "invoice:download": { CUSTOMER: "own", FINANCE: true },
  "kyc:read-status": { CUSTOMER: "own", SUPPORT: true, FINANCE: true, ADMIN: true },

  "subscription:cancel-at-period-end": { CUSTOMER: "own", SUPPORT: true, FINANCE: true },
  "subscription:cancel-now": { FINANCE: true },
  "refund:request": { SUPPORT: true, FINANCE: true },
  "refund:approve": { FINANCE: "cond" },
  "dispute:read": { FINANCE: true },
  "export:reconciliation": { FINANCE: true },

  "webhook:read": { FINANCE: "cond", ADMIN: true },
  "webhook:replay": { ADMIN: true },
  "webhook:recover": { ADMIN: true },
  "kyc:review": { ADMIN: true },
  "user:manage": { ADMIN: "cond" },
  "access-review:export": { ADMIN: true },
  "audit:read": { FINANCE: "cond", ADMIN: true },
  "entitlement:override": { ADMIN: true },
} as const satisfies Record<Action, Row>;

/** Lookup form of ACCESS_MATRIX: Maps, so a request-supplied string can never reach a prototype key. */
const ROWS: ReadonlyMap<string, ReadonlyMap<Role, Grant>> = new Map(
  Object.entries(ACCESS_MATRIX).map(([action, row]) => [action, new Map(Object.entries(row) as Array<[Role, Grant]>)]),
);

/** Actions that need a fresh step-up (password + TOTP ≤ 5 min) — docs/fintech/07 §3.4, FJ5. */
export const STEP_UP_ACTIONS: ReadonlySet<Action> = new Set<Action>([
  "refund:approve",
  "subscription:cancel-now",
  "export:reconciliation",
  "user:manage",
  "webhook:replay",
  "webhook:recover",
  "entitlement:override",
  "access-review:export",
]);

/** Webhook types Finance may read in the webhook history (docs/fintech/06 §4). */
const FINANCIAL_EVENT_PREFIXES = [
  "checkout.session.",
  "customer.subscription.",
  "invoice.",
  "charge.",
  "refund.",
  "payment_intent.",
];

/** Audit actions Finance may read (docs/fintech/07: "Financial events"). */
export const FINANCIAL_AUDIT_ACTIONS: ReadonlySet<string> = new Set([
  "checkout_session_created",
  "checkout_completed",
  "subscription_created",
  "subscription_updated",
  "subscription_cancel_requested",
  "subscription_cancelled",
  "subscription_reactivated",
  "entitlement_changed",
  "entitlement_manual_override",
  "payment_succeeded",
  "payment_failed",
  "payment_action_required",
  "dispute_opened",
  "refund_requested",
  "refund_approved",
  "refund_rejected",
  "refund_created",
  "refund_succeeded",
  "refund_failed",
  "financial_details_viewed",
  "reconciliation_exported",
]);

export function isFinancialEventType(type: string): boolean {
  return FINANCIAL_EVENT_PREFIXES.some((prefix) => type.startsWith(prefix));
}

type ConditionalAction = "refund:approve" | "webhook:read" | "audit:read" | "user:manage";

/** The contextual rule for each "cond" grant in ACCESS_MATRIX (one per conditional action). */
const CONDITIONS: Record<ConditionalAction, (user: PolicyUser, ctx: PolicyCtx | undefined) => boolean> = {
  // Separation of duties (ADR-004): above the threshold the approver must not be the requester.
  "refund:approve": (user, ctx) => {
    const r = ctx?.refund;
    if (!r) return false;
    return r.amountCents <= r.dualApprovalThresholdCents || r.requestedById !== user.id;
  },
  "webhook:read": (_user, ctx) =>
    typeof ctx?.webhookEventType === "string" && isFinancialEventType(ctx.webhookEventType),
  "audit:read": (_user, ctx) =>
    typeof ctx?.auditAction === "string" && FINANCIAL_AUDIT_ACTIONS.has(ctx.auditAction),
  // Admins never change their own role/MFA/status (F07 matrix: "not own role").
  "user:manage": (user, ctx) => typeof ctx?.targetUserId === "string" && ctx.targetUserId !== user.id,
};

/**
 * Central authorization decision. `resource` must be loaded from the DB; `ctx` computed
 * server-side. Never derived from request input.
 */
export function can(
  user: PolicyUser,
  action: Action,
  resource?: PolicyResource,
  ctx?: PolicyCtx,
): boolean {
  const row = ROWS.get(action);
  const grant = row?.get(user.role);
  if (grant === undefined) return false;
  if (grant === true) return true;
  if (grant === "own") return !!resource?.ownerUserId && resource.ownerUserId === user.id;
  // A "cond" grant only exists on the four ConditionalAction rows (checked by FJ4-T1).
  return CONDITIONS[action as ConditionalAction](user, ctx);
}

/**
 * Role-level check without a resource ("may this role ever do this?"). Used for collection
 * routes (search, queues). "own" counts as allowed: the query is then scoped to the caller.
 * Conditional rows are allowed here; the per-item rule is applied when the item is known.
 */
export function canAny(user: PolicyUser, action: Action): boolean {
  const row = ROWS.get(action);
  return row?.get(user.role) !== undefined;
}

export function requiresStepUp(action: Action): boolean {
  return STEP_UP_ACTIONS.has(action);
}
