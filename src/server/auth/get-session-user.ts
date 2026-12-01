import "server-only";

import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import type { SessionUser } from "@/server/http/with-api";
import { loginRedirectUrl } from "@/shared/security/safe-next-path";
import { isStaffRole, resolveSessionFromToken, SESSION_COOKIE } from "./session";

/** The signed-in user, or null (no redirect). For layouts that render for everyone. */
export async function getOptionalSessionUser(now = new Date()): Promise<SessionUser | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value ?? null;
  const resolved = await resolveSessionFromToken(token, now);
  if (!resolved || !resolved.user.isActive) return null;
  return {
    id: resolved.user.id,
    email: resolved.user.email,
    displayName: resolved.user.displayName,
    role: resolved.user.role,
    isActive: resolved.user.isActive,
    mfaCompletedAt: resolved.session.mfaCompletedAt,
    stepUpAt: resolved.session.stepUpAt,
    sessionId: resolved.session.id,
  };
}

export async function getSessionUser(now = new Date()): Promise<SessionUser> {
  const user = await getOptionalSessionUser(now);
  if (!user) {
    const pathname = (await headers()).get("x-pathname");
    redirect(loginRedirectUrl({ expired: true, next: pathname }));
  }
  if (isStaffRole(user.role) && !user.mfaCompletedAt) {
    redirect("/mfa");
  }
  return user;
}

export function requireRole(
  user: SessionUser,
  roles: Role[],
): SessionUser {
  if (!roles.includes(user.role)) {
    notFound();
  }
  return user;
}
