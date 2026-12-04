import "server-only";

import { write } from "@/server/audit/audit";
import { dummyPasswordHash, hashPassword, verifyPassword } from "@/server/auth/password";
import {
  createSession,
  hashToken,
  invalidateAllSessions,
  invalidateSessionByTokenHash,
  isStaffRole,
} from "@/server/auth/session";
import { prisma } from "@/server/db/prisma";
import { AppError, UnauthenticatedError } from "@/server/http/errors";
import type { SessionUser } from "@/server/http/with-api";
import type { LoginInput, RegisterInput } from "@/shared/schemas";

type ReqMeta = { requestId: string; ip?: string | null };

const GENERIC_FAIL = "Invalid email or password";

/**
 * Login (platform sessions). Same error and the same Argon2 cost whether the email exists or
 * not; on success all earlier sessions are dropped and a fresh one is minted (rotation).
 * Returns the raw session token for the route to put in the cookie — never logged.
 */
export async function login(
  body: LoginInput,
  meta: ReqMeta & { userAgent?: string | null },
): Promise<{ token: string }> {
  const user = await prisma.user.findUnique({ where: { email: body.email } });
  const hash = user?.passwordHash ?? (await dummyPasswordHash());
  const ok = await verifyPassword(hash, body.password);

  if (!user || !user.isActive || !ok) {
    await prisma.$transaction(async (tx) => {
      await write(tx, {
        actorId: user?.id ?? null,
        actorRole: user?.role ?? null,
        action: "login_failure",
        resourceType: "user",
        resourceId: user?.id ?? null,
        result: "failure",
        // Never store the raw email.
        metadata: { reasonCode: "invalid_credentials" },
        ip: meta.ip,
        requestId: meta.requestId,
      });
    });
    throw new UnauthenticatedError(GENERIC_FAIL);
  }

  await invalidateAllSessions(user.id);
  // Customers may use the app without MFA; staff must complete /api/auth/mfa/challenge (FT-21).
  const mfaCompletedAt = isStaffRole(user.role) ? null : new Date();
  const { token } = await createSession({
    userId: user.id,
    ip: meta.ip,
    userAgent: meta.userAgent,
    mfaCompletedAt,
  });

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "login_success",
      resourceType: "user",
      resourceId: user.id,
      result: "success",
      ip: meta.ip,
      requestId: meta.requestId,
    });
  });

  return { token };
}

/**
 * Public registration (CUSTOMER only). The caller always answers with the same body, so the
 * result is not returned — an existing email and a unique-constraint race look like success.
 */
export async function register(body: RegisterInput, meta: ReqMeta): Promise<void> {
  const passwordHash = await hashPassword(body.password);
  try {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email: body.email } });
      if (existing) return;
      const user = await tx.user.create({
        data: { email: body.email, passwordHash, role: "CUSTOMER" },
      });
      // A customer owns exactly one account (schema); without it checkout and billing 404.
      // Registration collects no legal name, so it starts empty (Identity-NPI, never invented).
      await tx.account.create({ data: { ownerUserId: user.id, legalName: "" } });
      await write(tx, {
        actorId: user.id,
        actorRole: "CUSTOMER",
        action: "user_registered",
        resourceType: "user",
        resourceId: user.id,
        result: "success",
        ip: meta.ip,
        requestId: meta.requestId,
      });
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    // Unique constraint race → still generic success (no enumeration).
  }
}

/** Logout: drop the presented session (if any) and audit the logout. */
export async function logout(
  user: SessionUser | null,
  token: string | null,
  meta: ReqMeta,
): Promise<void> {
  if (token) await invalidateSessionByTokenHash(hashToken(token));
  if (!user) return;
  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "logout",
      resourceType: "user",
      resourceId: user.id,
      result: "success",
      ip: meta.ip,
      requestId: meta.requestId,
    });
  });
}
