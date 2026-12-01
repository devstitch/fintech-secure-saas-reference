import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { getEnv } from "@/server/config/env";
import { prisma } from "@/server/db/prisma";
import type { Role } from "@prisma/client";
import { write } from "@/server/audit/audit";

export const SESSION_COOKIE = "sf_session";
export const ABSOLUTE_TTL_MS = 8 * 60 * 60 * 1000;
export const STEP_UP_TTL_MS = 5 * 60 * 1000;

/** Staff roles: MFA required, shorter idle timeout (docs/fintech/07 §1). */
export const STAFF_ROLES = ["SUPPORT", "FINANCE", "ADMIN"] as const;

export function isStaffRole(role: string): boolean {
  return (STAFF_ROLES as readonly string[]).includes(role);
}

export function idleTimeoutMsForRole(role: string): number {
  const env = getEnv();
  const minutes = isStaffRole(role) ? env.STAFF_IDLE_TIMEOUT_MIN : env.CUSTOMER_IDLE_TIMEOUT_MIN;
  return minutes * 60 * 1000;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function mintSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export async function createSession(input: {
  userId: string;
  ip?: string | null;
  userAgent?: string | null;
  now?: Date;
  mfaCompletedAt?: Date | null;
}): Promise<{ token: string; expiresAt: Date }> {
  const now = input.now ?? new Date();
  const token = mintSessionToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(now.getTime() + ABSOLUTE_TTL_MS);
  await prisma.session.create({
    data: {
      userId: input.userId,
      tokenHash,
      expiresAt,
      lastSeenAt: now,
      mfaCompletedAt: input.mfaCompletedAt ?? null,
      ip: input.ip ?? null,
      userAgent: input.userAgent ?? null,
    },
  });
  return { token, expiresAt };
}

export async function rotateSession(input: {
  userId: string;
  previousTokenHash?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  now?: Date;
  mfaCompletedAt?: Date | null;
}): Promise<{ token: string; expiresAt: Date }> {
  if (input.previousTokenHash) {
    await prisma.session.deleteMany({ where: { tokenHash: input.previousTokenHash } });
  }
  return createSession(input);
}

export async function invalidateSessionByTokenHash(tokenHash: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash } });
}

export async function invalidateAllSessions(userId: string): Promise<void> {
  await prisma.session.deleteMany({ where: { userId } });
}

export type ResolvedSession = {
  user: {
    id: string;
    email: string;
    displayName: string;
    role: Role;
    isActive: boolean;
  };
  session: {
    id: string;
    tokenHash: string;
    expiresAt: Date;
    lastSeenAt: Date;
    mfaCompletedAt: Date | null;
    stepUpAt: Date | null;
  };
};

/**
 * Validate token: hash → session → absolute + role idle expiry + user.isActive.
 * Touches lastSeenAt on success.
 */
export async function resolveSessionFromToken(
  token: string | null | undefined,
  now = new Date(),
): Promise<ResolvedSession | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= now.getTime()) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    return null;
  }
  const idleMs = idleTimeoutMsForRole(session.user.role);
  if (now.getTime() - session.lastSeenAt.getTime() > idleMs) {
    await prisma.$transaction(async (tx) => {
      await tx.session.deleteMany({ where: { id: session.id } });
      await write(tx, {
        actorId: session.user.id,
        actorRole: session.user.role,
        action: "session_expired",
        resourceType: "session",
        resourceId: session.id,
        result: "denied",
        metadata: { reasonCode: "idle_timeout" },
      });
    });
    return null;
  }
  if (!session.user.isActive) {
    return null;
  }
  await prisma.session.update({
    where: { id: session.id },
    data: { lastSeenAt: now },
  });
  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      displayName: session.user.displayName || session.user.email.split("@")[0] || "User",
      role: session.user.role,
      isActive: session.user.isActive,
    },
    session: {
      id: session.id,
      tokenHash: session.tokenHash,
      expiresAt: session.expiresAt,
      lastSeenAt: now,
      mfaCompletedAt: session.mfaCompletedAt,
      stepUpAt: session.stepUpAt,
    },
  };
}

export function parseSessionCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === SESSION_COOKIE) {
      return decodeURIComponent(rest.join("="));
    }
  }
  return null;
}

export function sessionCookieHeader(
  token: string,
  opts: { secure: boolean; maxAgeSeconds: number },
): string {
  const parts = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${opts.maxAgeSeconds}`,
  ];
  if (opts.secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookieHeader(secure: boolean): string {
  const parts = [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}
