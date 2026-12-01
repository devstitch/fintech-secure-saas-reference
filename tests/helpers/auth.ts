import { PrismaClient } from "@prisma/client";
import { hashPassword } from "@/server/auth/password";
import {
  SESSION_COOKIE,
  createSession,
  hashToken,
  isStaffRole,
} from "@/server/auth/session";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { callRoute } from "./call-route";

export const ORIGIN = "http://localhost:3000";

const prisma = new PrismaClient({
  datasources: { db: { url: process.env.DATABASE_MIGRATOR_URL ?? process.env.DATABASE_URL } },
});

export function cookieHeader(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}`;
}

export function tokenFromSetCookie(res: Response): string {
  const raw = res.headers.get("set-cookie") ?? "";
  const match = raw.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`));
  if (!match) throw new Error("missing session cookie");
  return decodeURIComponent(match[1]!);
}

export async function ensureUser(
  prismaClient: PrismaClient,
  input: {
    email: string;
    role: "CUSTOMER" | "SUPPORT" | "FINANCE" | "ADMIN";
    password?: string;
  },
) {
  const password = input.password ?? "CorrectHorseBattery!";
  const existing = await prismaClient.user.findUnique({ where: { email: input.email } });
  if (existing) {
    return { user: existing, password };
  }
  const user = await prismaClient.user.create({
    data: {
      email: input.email,
      passwordHash: await hashPassword(password),
      role: input.role,
      displayName: input.email.split("@")[0] ?? "user",
    },
  });
  return { user, password };
}

/** Mark a staff session MFA-complete so suites can call staff routes. */
async function completeMfaForToken(token: string): Promise<void> {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session) return;
  if (!isStaffRole(session.user.role)) return;
  await prisma.session.update({
    where: { id: session.id },
    data: { mfaCompletedAt: new Date() },
  });
}

export async function loginAs(
  email: string,
  password = "CorrectHorseBattery!",
  opts: { completeMfa?: boolean } = {},
): Promise<{ token: string; cookie: string }> {
  const completeMfa = opts.completeMfa !== false;
  const res = await callRoute(loginPost, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify({ email, password }),
  });
  if (res.status !== 200) {
    throw new Error(`login failed: ${res.status} ${await res.text()}`);
  }
  const token = tokenFromSetCookie(res);
  if (completeMfa) await completeMfaForToken(token);
  return { token, cookie: cookieHeader(token) };
}

export async function sessionFor(
  userId: string,
  opts: { completeMfa?: boolean } = {},
): Promise<{ token: string; cookie: string }> {
  const completeMfa = opts.completeMfa !== false;
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const mfaCompletedAt =
    completeMfa || !user || !isStaffRole(user.role) ? new Date() : null;
  const { token } = await createSession({ userId, mfaCompletedAt });
  return { token, cookie: cookieHeader(token) };
}

/** Mark session step-up fresh so stepUp:true routes can proceed in tests. */
export async function markSessionStepUp(token: string): Promise<void> {
  await prisma.session.update({
    where: { tokenHash: hashToken(token) },
    data: { stepUpAt: new Date() },
  });
}
