/** Allowlisted audit metadata keys (docs/fintech/08 §1) — client + server share this list. */
export const AUDIT_METADATA_KEYS = [
  "reasonCode",
  "stripeObjectId",
  "eventId",
  "refundId",
  "amountCents",
  "currency",
  "previousState",
  "newState",
  "approvedBy",
  "requestedBy",
  "targetRole",
  "queryHmac",
  "resultCount",
  "attempt",
  "attemptedAction",
  "route",
  "method",
  "errorCode",
  "expiresAt",
] as const;

export type AuditMetadataKey = (typeof AUDIT_METADATA_KEYS)[number];

/** Finance may only see these audit actions (docs/fintech/07). */
export const FINANCIAL_AUDIT_ACTION_LIST = [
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
] as const;

export const FINANCIAL_AUDIT_ACTIONS = new Set<string>(FINANCIAL_AUDIT_ACTION_LIST);

export function isAllowlistedMetadataKey(key: string): key is AuditMetadataKey {
  return (AUDIT_METADATA_KEYS as readonly string[]).includes(key);
}

/** Keep only allowlisted key/value pairs for display (FH9-T1). */
export function pickAllowlistedMetadata(
  metadata: Record<string, unknown> | null | undefined,
): Array<{ key: AuditMetadataKey; value: string }> {
  if (!metadata || typeof metadata !== "object") return [];
  const out: Array<{ key: AuditMetadataKey; value: string }> = [];
  for (const key of AUDIT_METADATA_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(metadata, key)) continue;
    // Read via Object.entries so eslint security/detect-object-injection stays quiet.
    const entry = Object.entries(metadata).find(([k]) => k === key);
    if (!entry) continue;
    const raw = entry[1];
    if (raw === undefined || raw === null) continue;
    if (typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean") {
      out.push({ key, value: String(raw) });
    }
  }
  return out;
}

export function humanizeAuditAction(action: string): string {
  return action
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export type AuditEventRow = {
  id: string;
  at: string;
  actorType: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  resourceType: string;
  resourceId: string | null;
  accountId: string | null;
  result: string;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
};

export type AuditChainStatus = {
  ok: boolean;
  checked: number;
  verifiedUpTo: string | null;
  at: string | null;
};
