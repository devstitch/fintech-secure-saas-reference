import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import type { BrowserContext, Page } from "@playwright/test";

// Playwright's test process does not load `.env` unless we do (webServer has its own env).
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

/** Must match `SESSION_COOKIE` in src/server/auth/session.ts (no server-only import). */
export const SESSION_COOKIE = "sf_session";
const ABSOLUTE_TTL_MS = 8 * 60 * 60 * 1000;

export const SEED = {
  "CU-A": "cu-a@example.test",
  "CU-B": "cu-b@example.test",
  "CU-C": "cu-c@example.test",
  "SUP-1": "sup-1@example.test",
  "FIN-1": "fin-1@example.test",
  "FIN-2": "fin-2@example.test",
  "ADM-1": "adm-1@example.test",
} as const;

export type SeedKey = keyof typeof SEED;

const prisma = new PrismaClient({
  datasources: {
    db: { url: process.env.DATABASE_MIGRATOR_URL ?? process.env.DATABASE_URL },
  },
});

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function mintToken(): string {
  return randomBytes(32).toString("base64url");
}

function cookieHost(baseURL: string): string {
  try {
    return new URL(baseURL).hostname;
  } catch {
    return "localhost";
  }
}

/**
 * Mint a DB session for a seed persona and attach the HttpOnly cookie.
 * Staff sessions are MFA-complete so role layouts do not bounce to /mfa.
 */
export async function loginAsSeed(
  page: Page,
  key: SeedKey,
  opts: { stepUp?: boolean } = {},
): Promise<{ userId: string; email: string; token: string }> {
  const email = SEED[key];
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    throw new Error(
      `Seed user ${key} (${email}) missing — run npm run db:seed with SEED_PASSWORD set`,
    );
  }

  const now = new Date();
  const token = mintToken();
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + ABSOLUTE_TTL_MS),
      lastSeenAt: now,
      mfaCompletedAt: now,
      stepUpAt: opts.stepUp ? now : null,
    },
  });

  const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

  const secure = process.env.COOKIE_SECURE === "true";

  await page.context().addCookies([
    {
      name: SESSION_COOKIE,
      value: token,
      domain: cookieHost(baseURL),
      path: "/",
      httpOnly: true,
      // Match server COOKIE_SECURE. Chromium also accepts Secure on http://localhost.
      secure,
      sameSite: "Lax",
    },
  ]);

  return { userId: user.id, email, token };
}

export async function clearSession(context: BrowserContext): Promise<void> {
  await context.clearCookies();
}

export async function ensureSeedUsers(): Promise<void> {
  const missing: string[] = [];
  for (const [key, email] of Object.entries(SEED)) {
    const row = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!row) missing.push(`${key} (${email})`);
  }
  if (missing.length) {
    throw new Error(`Missing seed users: ${missing.join(", ")}. Run npm run db:seed.`);
  }
}

export { prisma as e2ePrisma };
