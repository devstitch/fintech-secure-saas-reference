import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { buildCsp, buildCspReportTo, isCheckoutRedirectPath } from "@/shared/security/csp";
import { isDevelopment } from "@/shared/security/runtime-mode";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Edge middleware: request ID and security headers (platform baseline).
 * CSP for billing pages (Stripe Checkout redirect, report endpoint, script inventory) is the
 * UI workstream's (FH2, docs/fintech/03 §7).
 * Must NOT read the database or make authorization decisions.
 */
export function middleware(request: NextRequest) {
  const incoming = request.headers.get("x-request-id");
  const requestId = incoming && UUID_RE.test(incoming) ? incoming : crypto.randomUUID();

  const path = request.nextUrl.pathname;
  const checkoutRedirect = isCheckoutRedirectPath(path);

  // Next extracts the nonce from the CSP on the *request* and stamps inline scripts.
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce, { dev: isDevelopment, checkoutRedirect });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-request-id", requestId);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  // Path only — used by getSessionUser() to preserve deep links on login (F-17).
  requestHeaders.set("x-pathname", path);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set("x-request-id", requestId);
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  );
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("Report-To", buildCspReportTo());

  if (request.nextUrl.protocol === "https:") {
    response.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  // Billing and staff pages must not be bfcache'd or shared-cached (docs/fintech/02 §5).
  if (
    path.startsWith("/billing") ||
    path.startsWith("/pricing") ||
    path.startsWith("/support") ||
    path.startsWith("/finance") ||
    path.startsWith("/admin") ||
    path.startsWith("/mfa")
  ) {
    response.headers.set("Cache-Control", "no-store");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|nav_ico.ico).*)"],
};
