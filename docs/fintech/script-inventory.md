# Script inventory — pricing & billing surfaces (SAQ A evidence)

Last review: **2026-12-03** (FH2). Owner: Frontend / UI (Hassan).

This inventory lists every script that may execute on **pricing** and **billing** pages. No
analytics, tag managers, or unreviewed third-party scripts are allowed (P14, docs/fintech/03 §7).
Card entry happens only on Stripe-hosted Checkout (`checkout.stripe.com`); our pages never load
Stripe.js for Elements.

| # | Source (URL / path pattern) | Purpose | Owner | Integrity | Review date |
|---|---|---|---|---|---|
| 1 | First-party Next.js App Router bundles under `/_next/static/chunks/*` | UI hydration and client navigation for pricing/billing | App team | First-party build (deployed with this repo; not third-party CDN) | 2026-12-03 |
| 2 | First-party Next.js webpack runtime `/_next/static/chunks/webpack-*.js` (when present) | Module loading for first-party chunks | App team | First-party build | 2026-12-03 |
| 3 | First-party Next.js polyfills `/_next/static/chunks/polyfills-*.js` (when present) | Browser compatibility for supported browsers | App team | First-party build | 2026-12-03 |
| 4 | Inline bootstrap scripts emitted by Next.js with a **per-request CSP nonce** | Framework bootstrapping only; no third-party code | App team | Nonce (`script-src 'nonce-…' 'strict-dynamic'`) — not SRI | 2026-12-03 |

## Explicitly not allowed on pricing/billing

- Google Tag Manager, Segment, Mixpanel, Hotjar, or any marketing/analytics pixel
- Stripe.js / Elements (`js.stripe.com`) on our origin (Checkout is a full redirect)
- Any remote script whose source is not listed above

## How CI checks this

Playwright (`tests/e2e/fh2-pricing-csp.spec.ts`) loads `/pricing`, collects every `script[src]`
and inline script, and fails if any remote `src` is outside `/_next/` (first-party) or if a
script host is not covered by this inventory.

## CSP companion

Middleware builds CSP via `src/shared/security/csp.ts`:

- `script-src 'self' 'nonce-…' 'strict-dynamic'` (plus `'unsafe-eval'` in development only)
- `frame-ancestors 'none'`
- `form-action 'self' https://checkout.stripe.com` on `/pricing` and `/billing*`
- `report-uri` / `report-to` → `/csp-report`
