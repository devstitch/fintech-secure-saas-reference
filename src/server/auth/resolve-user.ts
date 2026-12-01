import "server-only";

import type { SessionUser } from "@/server/http/with-api";
import { parseSessionCookie, resolveSessionFromToken } from "./session";

/** Shared session → user resolution used by withApi and getSessionUser. */
export async function resolveUserFromRequest(
  request: Request,
  now = new Date(),
): Promise<SessionUser | null> {
  const token = parseSessionCookie(request.headers.get("cookie"));
  const resolved = await resolveSessionFromToken(token, now);
  if (!resolved) return null;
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
