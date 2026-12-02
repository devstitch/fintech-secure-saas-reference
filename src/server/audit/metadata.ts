import "server-only";

/**
 * Audit metadata allowlist — docs/fintech/08 §1.
 *
 * Never in audit metadata: card data (even last4), full billing address, KYC document data,
 * free-text notes, raw Stripe objects, emails or names. Only the keys below are accepted and
 * every value must be a short primitive. Anything else is a programming error and throws, so
 * a leak fails loudly in tests instead of landing in an append-only table.
 */
export const AUDIT_METADATA_KEYS = [
  "reasonCode", // closed enum codes only, e.g. "duplicate", "invalid_credentials", "idle_timeout"
  "stripeObjectId", // cus_/sub_/in_/pi_/ch_/re_/cs_/dp_ ids
  "eventId", // evt_ id or inbox id
  "refundId",
  "amountCents", // refunds only
  "currency",
  "previousState",
  "newState",
  "approvedBy", // internal user id
  "requestedBy", // internal user id
  "targetRole", // role_changed
  "queryHmac", // customer_lookup: HMAC of the search term, never the term
  "resultCount",
  "attempt",
  "attemptedAction", // access_denied: the policy action that was refused, e.g. "refund:approve"
  "route", // access_denied safety net: route template, never a concrete URL
  "method",
  "errorCode",
  "expiresAt",
] as const;

export type AuditMetadataKey = (typeof AUDIT_METADATA_KEYS)[number];
export type AuditMetadata = Partial<Record<AuditMetadataKey, string | number | boolean | null>>;

const MAX_STRING = 200;

export class AuditMetadataError extends Error {
  constructor(key: string, problem: string) {
    // Names the key, never the value.
    super(`Audit metadata key "${key}" rejected: ${problem}`);
    this.name = "AuditMetadataError";
  }
}

/** Validate and return a plain, key-sorted copy. Throws on any disallowed key or value. */
export function sanitizeAuditMetadata(input: AuditMetadata | undefined): AuditMetadata {
  const out: AuditMetadata = {};
  if (!input) return out;
  for (const key of Object.keys(input).sort()) {
    if (!(AUDIT_METADATA_KEYS as readonly string[]).includes(key)) {
      throw new AuditMetadataError(key, "not in allowlist");
    }
    const value = input[key as AuditMetadataKey];
    if (value === undefined) continue;
    if (value !== null && !["string", "number", "boolean"].includes(typeof value)) {
      throw new AuditMetadataError(key, "value must be a primitive");
    }
    if (typeof value === "string" && value.length > MAX_STRING) {
      throw new AuditMetadataError(key, "value too long");
    }
    if (typeof value === "number" && !Number.isFinite(value)) {
      throw new AuditMetadataError(key, "value must be finite");
    }
    out[key as AuditMetadataKey] = value;
  }
  return out;
}
