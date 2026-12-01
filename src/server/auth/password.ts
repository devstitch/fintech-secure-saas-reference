import "server-only";

import { hash, verify, argon2id } from "argon2";
import { ValidationFailedError } from "@/server/http/errors";

/** OWASP minimum Argon2id: m=19456 KiB, t=2, p=1 (docs/09 §2). */
const ARGON2_OPTS = {
  type: argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

/** Small bundled common-password denylist (synthetic / well-known only). */
const COMMON_PASSWORDS = new Set(
  [
    "password",
    "password123",
    "password1234",
    "123456789012",
    "qwertyuiopas",
    "letmein12345",
    "welcome12345",
    "adminadmin12",
    "changeme1234",
    "secureflow12",
    "fintechsaas12",
  ].map((p) => p.toLowerCase()),
);

export function assertPasswordPolicy(password: string): void {
  if (password.length < 12 || password.length > 128) {
    throw new ValidationFailedError([{ path: "password", issue: "length" }]);
  }
  if (COMMON_PASSWORDS.has(password.toLowerCase())) {
    throw new ValidationFailedError([{ path: "password", issue: "too_common" }]);
  }
}

export async function hashPassword(password: string): Promise<string> {
  assertPasswordPolicy(password);
  return hash(password, ARGON2_OPTS);
}

/** Hash recovery codes / opaque tokens (no interactive password policy). */
export async function hashOpaqueSecret(value: string): Promise<string> {
  return hash(value, ARGON2_OPTS);
}

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}

/** Dummy hash for constant-time-ish unknown-email login path. */
let cachedDummy: string | null = null;

export async function dummyPasswordHash(): Promise<string> {
  if (!cachedDummy) {
    cachedDummy = await hash("not-a-real-password-dummy-value", ARGON2_OPTS);
  }
  return cachedDummy;
}
