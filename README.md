# FinTech Secure SaaS — Payments, Subscriptions & Financial-Data Reference

https://github.com/user-attachments/assets/d4bc555e-375b-4cb3-abd8-0d15e6499ae7

> **A learning reference implementation, not a certified or production-ready system.**
> Stripe **test mode** only. All data is synthetic. Nothing here is legal, compliance or audit advice.

FinTech Secure SaaS is a SaaS subscription product built to show how a team handles **payment and sensitive financial data**:

- Customers create an account, choose a plan, pay through **Stripe-hosted Checkout**, and get access only after the backend verifies payment through **signed webhooks**.
- Support, Finance and Admin staff see only what their role needs. Card data is masked or absent, refunds are controlled, and every sensitive action is audited.
- The design keeps **raw card data out of our systems**, makes webhook processing **idempotent and retry-safe**, and produces **evidence** a client could use in a PCI, GLBA or SOC 2 review.

The engineering mindset:

> Minimise sensitive data. Minimise access. Minimise compliance scope. Keep critical workflows deterministic and auditable. Make security controls visible and provable.

## What it demonstrates

| Control | Where | Proven by |
|---|---|---|
| Card data never enters our app (hosted Checkout, tokens only) | [fintech/03](docs/fintech/03-payment-architecture-pci-scope.md) | FT-01 – FT-04 |
| Vendor boundary: what goes to Stripe, what returns, what we store | [fintech/04](docs/fintech/04-vendor-boundary-map.md) | Boundary map + FT-04 |
| Verified, idempotent, retry-safe webhooks | [fintech/06](docs/fintech/06-webhook-architecture.md) | FT-05 – FT-12 |
| Subscription state driven by the server, never by the redirect | [fintech/05](docs/fintech/05-subscription-lifecycle.md) | FT-13 – FT-16 |
| Least-privilege roles: Customer, Support, Finance, Admin | [fintech/07](docs/fintech/07-access-control.md) | FT-17 – FT-23 |
| Audit trail for financial and admin actions | [fintech/08](docs/fintech/08-auditability.md) | FT-24, FT-25 |
| No payment data in logs, errors, UI or test data | [fintech/02](docs/fintech/02-data-inventory-classification.md) | FT-26 – FT-28 |
| Secrets & environment separation, production access | [fintech/09](docs/fintech/09-secrets-environments-production-access.md) | FT-29, FT-30 |
| SOC 2 control → evidence mapping | [fintech/12](docs/fintech/12-soc2-controls-evidence.md) | Evidence register |

## Tech stack

One **Next.js (App Router) + TypeScript** app (UI + Route Handlers), PostgreSQL (Prisma), **Stripe** (Checkout, Billing, Customer Portal, webhooks — test mode), Zod, pino, Vitest, Playwright, Stripe CLI for local webhooks, Docker Compose, GitHub Actions. It reuses the platform patterns from the original SecureFlow reference — see [docs/00-baseline-and-scope.md](docs/00-baseline-and-scope.md).

## Run locally

Needs Node 22+, Docker, and (from the webhook phase on) the Stripe CLI.

```bash
cp .env.example .env              # then replace the REPLACE_ME / change-me values; Stripe TEST keys only
npm ci
npm run docker:up                 # Postgres 16 on :5432 (roles sf_app + sf_migrator created on first start)
npm run db:migrate                # applies migrations as sf_migrator
SEED_PASSWORD='<12+ chars>' npm run db:seed   # synthetic users CU-A…ADM-1 + plans (never in production)
npm run stripe:sync-plans         # test-mode Products/Prices from our plans (needs your rk_test_ key)
npm run dev                       # http://localhost:3000 — GET /api/health → {"status":"ok"}
```

Operations:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe   # local webhooks; copy the whsec_ into .env
npm run worker:webhooks           # one-shot drain of the webhook inbox + outbox (the server also polls, ADR-006)
npm run job:grace                 # GRACE -> SUSPENDED after the grace period (re-checks Stripe)
npm run job:reconcile             # entitlement vs Stripe; mismatches recorded for Finance
npm run evidence:collect          # SOC 2-style evidence -> evidence-exports/<date>/ (git-ignored)
```

Real Stripe test-mode smoke checks (opt-in): set `STRIPE_LIVE_TESTS=1` and `STRIPE_TEST_MODE_KEY=rk_test_…` in your shell, then `npm run test:stripe`.

### Tests

```bash
npm run docker:test:up            # isolated test Postgres on :5433 (no volume)
DATABASE_MIGRATOR_URL=postgresql://sf_migrator:test-migrator@127.0.0.1:5433/fintech_secure_saas_test npm run db:migrate
npm run lint && npm run typecheck
npm test                          # unit + integration
npm run test:security             # security suite (FT-xx tests land here)
npm run audit:verify              # audit hash-chain check
npm run check:schema              # FT-04: no column can hold card data or a raw payload
npm run check:repo                # FT-28: no card numbers or Stripe secrets in tracked files
npm run ft:dashboard              # regenerates docs/qa/ft-dashboard.md (FT-01..FT-30 results)
npm run test:coverage:policy      # policy/fintech.ts must stay at 100% branch coverage
npm run docker:test:down
```

`npm run test:e2e`, `npm run test:web` and `npm run check:bundle` belong to the UI workstream and run once those suites exist.

Test cards (e.g. `4242 4242 4242 4242`, decline and authentication cards) come from Stripe's testing documentation and are typed **only into Stripe Checkout**, never into our app.

## Documentation

Start at **[docs/README.md](docs/README.md)**.

## Security

See [SECURITY.md](SECURITY.md).

## License

MIT
