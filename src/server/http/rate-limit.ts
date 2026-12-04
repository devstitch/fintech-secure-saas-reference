import "server-only";

import { createHash } from "node:crypto";
import { RateLimitedError } from "./errors";

/**
 * In-memory rate limit store.
 * Multi-instance deployments need a shared store (e.g. Redis) behind RateLimitStore.
 */
export interface RateLimitStore {
  /** Returns count after incrementing; window starts on first hit. */
  hit(key: string, windowMs: number): { count: number; resetAt: number };
  /** Current window for a key without incrementing it (null when absent or expired). */
  peek(key: string): { count: number; resetAt: number } | null;
  reset(): void;
}

type WindowEntry = { count: number; resetAt: number };

export class MemoryRateLimitStore implements RateLimitStore {
  private readonly windows = new Map<string, WindowEntry>();

  hit(key: string, windowMs: number): { count: number; resetAt: number } {
    const now = Date.now();
    const existing = this.windows.get(key);
    if (!existing || existing.resetAt <= now) {
      const entry = { count: 1, resetAt: now + windowMs };
      this.windows.set(key, entry);
      return entry;
    }
    existing.count += 1;
    return existing;
  }

  peek(key: string): { count: number; resetAt: number } | null {
    const existing = this.windows.get(key);
    if (!existing || existing.resetAt <= Date.now()) return null;
    return existing;
  }

  reset(): void {
    this.windows.clear();
  }
}

export type RateLimitName = "login" | "register" | "default" | "mfaChallenge" | "webhook";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

let store: RateLimitStore = new MemoryRateLimitStore();

/** Test hook: replace or reset the store. */
export function setRateLimitStore(next: RateLimitStore): void {
  store = next;
}

export function resetRateLimits(): void {
  store.reset();
}

export function getRateLimitStore(): RateLimitStore {
  return store;
}

/** Hash email for limiter keys — never log the raw email. */
export function hashEmailKey(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

function enforce(key: string, limit: number, windowMs: number): void {
  const { count, resetAt } = store.hit(key, windowMs);
  if (count > limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
    throw new RateLimitedError(retryAfterSeconds);
  }
}

/**
 * Login: 5/min per IP+email AND 20/hour per IP.
 */
export function checkLoginRateLimit(ip: string, email: string): void {
  const emailKey = email ? hashEmailKey(email) : "missing";
  enforce(`login:ip-email:${ip}:${emailKey}`, 5, MINUTE);
  enforce(`login:ip:${ip}`, 20, HOUR);
}

/** Register: 5/hour per IP. */
export function checkRegisterRateLimit(ip: string): void {
  enforce(`register:ip:${ip}`, 5, HOUR);
}

/** Webhook endpoints: 600/min per source IP (no user identity on these routes). */
export function checkWebhookRateLimit(ip: string): void {
  enforce(`webhook:ip:${ip}`, 600, MINUTE);
}

/** CSP violation reports (/csp-report): 120/min per source IP; unauthenticated browser reports. */
export function checkCspReportRateLimit(ip: string): void {
  enforce(`csp-report:ip:${ip}`, 120, MINUTE);
}

/** Default authenticated routes: 300/min per user. */
export function checkDefaultRateLimit(userId: string): void {
  enforce(`default:user:${userId}`, 300, MINUTE);
}

/**
 * MFA brute-force bound (J18-T2): 5 FAILED code attempts per user per 10 minutes, counted across
 * challenge, enrol-verify and step-up together; the next attempt → 429. Successful attempts and
 * enrolment do not spend the budget, so ordinary sign-in and step-up are never throttled — the
 * previous "every request counts" version locked staff out of normal use (e2e 429s).
 */
const MFA_FAILURE_LIMIT = 5;
const MFA_FAILURE_WINDOW_MS = 10 * MINUTE;
const mfaFailureKey = (userId: string) => `mfaFailures:user:${userId}`;

export function checkMfaChallengeRateLimit(userId: string): void {
  const current = store.peek(mfaFailureKey(userId));
  if (current && current.count >= MFA_FAILURE_LIMIT) {
    throw new RateLimitedError(Math.max(1, Math.ceil((current.resetAt - Date.now()) / 1000)));
  }
}

/** Record one failed MFA code / step-up attempt for the user. */
export function recordMfaFailure(userId: string): void {
  store.hit(mfaFailureKey(userId), MFA_FAILURE_WINDOW_MS);
}

export function applyNamedRateLimit(
  name: RateLimitName,
  ctx: { ip: string; email?: string; userId?: string },
): void {
  switch (name) {
    case "login":
      checkLoginRateLimit(ctx.ip, ctx.email ?? "");
      return;
    case "register":
      checkRegisterRateLimit(ctx.ip);
      return;
    case "webhook":
      checkWebhookRateLimit(ctx.ip);
      return;
    case "default":
      if (!ctx.userId) throw new RateLimitedError(60);
      checkDefaultRateLimit(ctx.userId);
      return;
    case "mfaChallenge":
      if (!ctx.userId) throw new RateLimitedError(60);
      checkMfaChallengeRateLimit(ctx.userId);
      return;
    default: {
      const _exhaustive: never = name;
      void _exhaustive;
    }
  }
}

export function isRateLimitName(value: string): value is RateLimitName {
  return ["login", "register", "default", "mfaChallenge", "webhook"].includes(value);
}
