/**
 * Content-Security-Policy for every response (docs/09, H14). Pure: the middleware passes the
 * per-request nonce and the runtime mode, so the policy is unit-testable.
 *
 * - script-src: nonce + 'strict-dynamic', no 'unsafe-inline'. Next.js dev compiles client
 *   modules with eval(), so 'unsafe-eval' is added in development only.
 * - style-src 'unsafe-inline' is a known, accepted gap (frontend review F-20).
 */
export function buildCsp(nonce: string, opts: { dev: boolean }): string {
  const scriptSrc = `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.dev ? " 'unsafe-eval'" : ""}`;
  return [
    "default-src 'self'",
    scriptSrc,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
}
