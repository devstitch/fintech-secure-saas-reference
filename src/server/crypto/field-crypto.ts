import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getEnv, parseKeyringJson, resetEnvCache } from "@/server/config/env";

type Keyring = Map<string, Buffer>;

function loadKeyring(): Keyring {
  const env = getEnv();
  const parsed = parseKeyringJson(env.FIELD_ENCRYPTION_KEYRING);
  if (!parsed.ok) {
    throw new Error(parsed.message);
  }
  const ring = new Map(parsed.ring);
  for (const [version, key] of testExtraKeys) {
    ring.set(version, key);
  }
  return ring;
}

let testExtraKeys: Keyring = new Map();

/** Test-only: add older key versions (e.g. v1 after current becomes v2). */
export function setKeyringForTests(extra: Record<string, Buffer> | Keyring): void {
  testExtraKeys = extra instanceof Map ? new Map(extra) : new Map(Object.entries(extra));
}

export function resetKeyringForTests(): void {
  testExtraKeys = new Map();
}

/**
 * Encrypt plaintext with AES-256-GCM.
 * Format: `{version}:{iv_b64}:{ct_b64}:{tag_b64}` with AAD = record ID.
 */
export function encrypt(plain: string, recordId: string): string {
  const env = getEnv();
  const version = env.FIELD_ENCRYPTION_KEY_VERSION;
  const key = loadKeyring().get(version);
  if (!key) throw new Error("encryption key missing for FIELD_ENCRYPTION_KEY_VERSION");

  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(recordId, "utf8"));
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${version}:${iv.toString("base64")}:${ct.toString("base64")}:${tag.toString("base64")}`;
}

export function decrypt(value: string, recordId: string): string {
  const parts = value.split(":");
  if (parts.length !== 4) throw new Error("invalid_ciphertext");
  const [version, ivB64, ctB64, tagB64] = parts;
  const key = loadKeyring().get(version!);
  if (!key) throw new Error("unknown_key_version");

  const iv = Buffer.from(ivB64!, "base64");
  const ct = Buffer.from(ctB64!, "base64");
  const tag = Buffer.from(tagB64!, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from(recordId, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
}

export function encryptJson(value: unknown, recordId: string): string {
  return encrypt(JSON.stringify(value), recordId);
}

export function decryptJson<T = unknown>(value: string, recordId: string): T {
  return JSON.parse(decrypt(value, recordId)) as T;
}

/** Re-encrypt a ciphertext under the current key version (same AAD). */
export function reencrypt(value: string, recordId: string): string {
  return encrypt(decrypt(value, recordId), recordId);
}

export type ReencryptPlanRow = {
  table: string;
  id: string;
  field: string;
  fromVersion: string;
  toVersion: string;
};

/**
 * Dry-run by default: reports rows that would rotate. When dryRun is false, writes
 * the new ciphertext. Callers supply the rows already loaded from the DB.
 */
export function planReencrypt(
  rows: Array<{ table: string; id: string; field: string; ciphertext: string }>,
  opts: { dryRun?: boolean; write?: (row: ReencryptPlanRow & { ciphertext: string }) => Promise<void> } = {},
): { dryRun: boolean; wouldChange: number; changed: number; rows: ReencryptPlanRow[] } {
  const dryRun = opts.dryRun !== false;
  const current = getEnv().FIELD_ENCRYPTION_KEY_VERSION;
  const planned: ReencryptPlanRow[] = [];
  let changed = 0;

  for (const row of rows) {
    const version = row.ciphertext.split(":")[0] ?? "";
    if (version === current) continue;
    const next = reencrypt(row.ciphertext, row.id);
    const plan: ReencryptPlanRow = {
      table: row.table,
      id: row.id,
      field: row.field,
      fromVersion: version,
      toVersion: current,
    };
    planned.push(plan);
    if (!dryRun && opts.write) {
      // write is awaited by the script wrapper; sync plan stays pure for unit tests
      void opts.write({ ...plan, ciphertext: next });
      changed += 1;
    }
  }

  return { dryRun, wouldChange: planned.length, changed: dryRun ? 0 : changed, rows: planned };
}

/** Test helper: flush env cache after mutating process.env keyring values. */
export function reloadCryptoEnvForTests(): void {
  resetEnvCache();
}
