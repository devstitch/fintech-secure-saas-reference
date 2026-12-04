/**
 * Content-Security-Policy for every response (docs/09, H14, docs/fintech/03 §7, P14).
 * Pure: middleware passes the per-request nonce, runtime mode, and whether the path is a
 * pricing/billing surface that may redirect to Stripe Checkout.
 *
 * - script-src: nonce + 'strict-dynamic', no 'unsafe-inline'. Next.js dev compiles client
 *   modules with eval(), so 'unsafe-eval' is added in development only.
 * - style-src 'unsafe-inline' is a known, accepted gap (frontend review F-20).
 * - Checkout redirect surfaces additionally allow form-action to checkout.stripe.com and
 *   report violations to /csp-report (SAQ A script evidence).
 */

export type CspOptions = {
  dev: boolean;
  /** Pricing + billing pages that start Stripe Checkout redirect (FH2). */
  checkoutRedirect?: boolean;
};

export function buildCsp(nonce: string, opts: CspOptions): string {
  const scriptSrc = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ""}`;
  const formAction = opts.checkoutRedirect
    ? "form-action 'self' https://checkout.stripe.com"
    : "form-action 'self'";

  const parts = [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    formAction,
    "report-uri /csp-report",
    "report-to csp-endpoint",
  ];

  return parts.join("; ");
}

/** Report-To header value for CSP reporting (pairs with report-to csp-endpoint). */
export function buildCspReportTo(): string {
  return JSON.stringify({
    group: "csp-endpoint",
    max_age: 10886400,
    endpoints: [{ url: "/csp-report" }],
  });
}

/** Paths that may redirect the browser to Stripe Checkout (docs/fintech/03 §7). */
export function isCheckoutRedirectPath(pathname: string): boolean {
  return pathname === "/pricing" || pathname.startsWith("/pricing/") || pathname.startsWith("/billing");
}
