import "server-only";

import { createHash } from "node:crypto";

/** Fixed genesis previous-hash for the first event in the chain. */
export const AUDIT_GENESIS_HASH =
  "0000000000000000000000000000000000000000000000000000000000000000";

/** Advisory lock key serialising audit chain writes within a transaction. */
export const AUDIT_CHAIN_LOCK_KEY = 872_014_30;

/** Every stored column except `hash` — the exact input to the hash (docs/fintech/08 §3). */
export type AuditCanonicalFields = {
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
  metadata: Record<string, unknown>;
  ip: string | null;
  requestId: string | null;
  prevHash: string;
};

/** Deterministic JSON: sorted object keys, arrays preserved in order. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortKeys(value));
}

function sortKeys(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(sortKeys);
  const obj = value as Record<string, unknown>;
  const entries = Object.keys(obj)
    .sort()
    .map((key) => [key, sortKeys(Reflect.get(obj, key))] as const);
  return Object.fromEntries(entries);
}

/**
 * hash = SHA-256(prevHash ‖ "\n" ‖ canonical_json(event without hash)), hex.
 */
export function computeAuditHash(prevHash: string, fields: AuditCanonicalFields): string {
  const canonical = canonicalJson(fields);
  return createHash("sha256").update(`${prevHash}\n${canonical}`, "utf8").digest("hex");
}
