# CLAUDE.md — FinTech Secure SaaS

## What this repo is
A FinTech reference: a SaaS subscription product where customers pay with Stripe (TEST
MODE ONLY), access comes only from verified server state, staff roles (SUPPORT, FINANCE,
ADMIN) see only what they need, and every financial action is auditable with evidence.
It reuses the SecureFlow platform patterns (docs/00-baseline-and-scope.md). It contains no
healthcare data and must never contain cardholder data.

## Source of truth (read before changing code)
- docs/00-baseline-and-scope.md       platform patterns carried over, project layout
- docs/fintech/02  data inventory: ALLOWED vs NEVER-STORE, role views
- docs/fintech/03  hosted Checkout, PCI-scope rules, never trust the redirect
- docs/fintech/04  vendor boundary map
- docs/fintech/05  subscription/entitlement state machine, failed payments, refunds
- docs/fintech/06  webhook rules W1–W15 (signature on raw body, inbox, idempotency, ordering, retries)
- docs/fintech/07  access matrix (CUSTOMER, SUPPORT, FINANCE, ADMIN)
- docs/fintech/08  audit catalogue and structure
- docs/fintech/09  secrets, environments, production access
- docs/fintech/14  API contract + data model — an endpoint exists ONLY if listed here
- docs/fintech/15  rules P1–P15 (non-negotiable)
- docs/fintech/16  FT-01..FT-30 acceptance tests
If code and docs disagree, the docs win. To deviate, write an ADR and stop for
architecture-review approval. Compliance questions go to the decision log in docs/fintech/01.

## Stack (fixed)
Next.js (App Router) + TypeScript strict, one app for UI and API. Route Handlers under
src/app/api wrapped with withApi(); pages are Server Components reading via
src/server/queries. Prisma + PostgreSQL · Stripe Node SDK (server only, restricted key) ·
Stripe CLI for local webhooks · Zod · pino · Vitest · Playwright · Docker Compose · GitHub
Actions. No Server Actions for mutations.

## Hard rules
1. NO CARD DATA: never accept, store, log, fixture, snapshot or send (incl. Stripe
   metadata) PAN, CVC, PIN or track data. Card entry happens only on Stripe-hosted pages.
2. Only src/server/payments/stripe-client.ts imports the Stripe SDK. No Stripe secret or
   webhook secret in client code, Git, logs, tests, screenshots or chat.
3. Checkout sessions: server-side, price from our DB, caller's own Stripe customer,
   internal IDs only in metadata, idempotency key.
4. Never grant access from the success redirect or anything the browser says.
5. Webhooks: verify signature on the RAW body first → inbox (unique stripe_event_id) → 2xx;
   process in the worker idempotently, order-tolerant (fetch current object), side effects
   via outbox, retries → dead-letter; audited replay/recovery.
6. Idempotency keys on every Stripe write call.
7. Authorization only via src/server/policy; role DTOs per docs/fintech/07; customers only
   their own account (scoped queries, 404 otherwise).
8. Refunds: FINANCE only, step-up, reason code, amount ≤ captured, dual approval above
   threshold (requester ≠ approver), audited.
9. Audit every financial/admin action in the same transaction; no card data or unnecessary
   NPI in audit metadata; staff reads of financial details audited before returning.
10. Live keys/events refused outside production; test keys refused in production.
11. No analytics/tag managers/unreviewed scripts on billing or staff pages; CSP + script
    inventory kept current.
12. Synthetic data only (@example.test); Stripe test cards only, typed only into Stripe.

## Workflow
- Branch per phase: feat/srv-fj<N>-<name> (server) or feat/ui-fh<N>-<name> (UI). Never commit
  to main.
- Named tests from each phase (e.g. FJ7-T3, FH4-T2) and FT IDs in security test names.
- Before "done": npm run lint && npm run typecheck && npm test && npm run test:security
  (+ test:e2e, check:bundle where relevant). Report real output.
- Fill the PR template honestly. Stop at the end of each phase and summarise.

## Workstreams
Server: src/server, src/app/api, src/shared/schemas, prisma, scripts, tests/{unit,
integration,security}, CI. UI: src/app pages/layouts, src/components, src/client, src/lib,
CSP in src/middleware.ts, tests/{web,e2e}, scripts/check-bundle.mjs. Every phase is reviewed
for architecture, quality and security and must be APPROVED before merge.
