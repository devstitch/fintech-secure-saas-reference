# F09 — Secrets, Environment Separation & Production Access

## 1. Secrets

| Secret | Where it lives | Rules |
|---|---|---|
| Stripe secret key | Secret manager → env at runtime | Use a **restricted key** (`rk_`) with only needed permissions (Checkout Sessions, Customers, Subscriptions, Invoices read, Refunds write, Billing Portal sessions, Events read); never a full secret key in app config if avoidable; never in frontend |
| Stripe webhook signing secret (`whsec_`) | Secret manager | One per endpoint/environment; rolled periodically; two accepted during rotation |
| DB credentials, encryption keys, KYC credentials | Secret manager | Least privilege; per environment |
| Publishable key | Not needed for hosted Checkout redirect | If added later (Elements), it is public by design — still never mix test/live |

**Never** in: frontend code or bundles · Git (including history) · screenshots · ClickUp/Jira/Slack/Pumble/chat · logs · test data · client messages · Stripe metadata.

CI and pre-commit: gitleaks rules for `sk_live_`, `rk_live_`, `sk_test_`, `rk_test_`, `whsec_` and generic high-entropy secrets; push protection on the repo.

## 2. Environment separation

| Environment | Stripe | Data | Keys |
|---|---|---|---|
| Local | Test mode + Stripe CLI forwarding | Synthetic seed | Developer's own test keys/restricted key |
| CI | Test mode signatures generated in tests; no network calls to Stripe in unit tests | Fixtures | Generated per run |
| Staging | Test mode (separate Stripe account or sandbox) | Synthetic | Staging-only secrets |
| Production | Live mode | Real | Live secrets — accessible only to the deployment platform |

Boot checks: outside production the app **refuses** `sk_live_`/`rk_live_` keys and live-mode webhook events (`livemode=true`); in production it refuses test keys. Production customer data is never copied to lower environments.

Implemented in `src/server/config/env.ts` (`stripeEnvIssues`) and enforced at server start by `src/instrumentation.ts`, which prints the error and exits with code 1 (FT-29). The rules:

- `STRIPE_SECRET_KEY` must be a restricted key (`rk_`). A full `sk_` key is refused unless `ALLOW_FULL_SECRET_KEY=true`, a visible exception that should stay `false`.
- `STRIPE_MODE` must match the key's mode: `live` only in production, `test` never in production.
- `STRIPE_WEBHOOK_SECRET` must start with `whsec_`. `STRIPE_WEBHOOK_SECRET_NEXT` is set only while rotating (W13), and must also start with `whsec_` and differ from the current secret.
- `.env.example` placeholders are refused outside development.
- Error messages name the variable, never the value.
- `next build` needs no configuration or secrets: env is read only when the server runs, so no key of any kind is baked into the image or the CI build.

## 3. Production access

- Least privilege; MFA everywhere; individual accounts — **no shared accounts**.
- Separate production credentials; developers have **no standing access** to production data or the live Stripe dashboard.
- Stripe dashboard roles: Finance users get the minimum Stripe role needed (e.g. refund analyst / view-only); Admin manages team membership; developers use test mode only.
- Controlled DB access through a time-boxed, approved, recorded session (same runbook as the healthcare module's production-access process); queries logged.
- Temporary elevated access expires automatically; access is removed on role change or departure the same day.
- **Quarterly access review**: export users/roles from the app, Stripe team, cloud IAM and DB roles; reviewer signs off; record stored as evidence ([F12](12-soc2-controls-evidence.md)).

## 4. Backup & recovery thinking

- Daily DB backups + point-in-time recovery; encrypted; restore tested quarterly into an isolated environment with verification queries (subscription counts, entitlement consistency vs Stripe, audit chain verify).
- **Stripe is the source of truth for payments**: after a restore, run the reconciliation job (list Stripe subscriptions/invoices since the restore point and re-apply via the same idempotent handlers) so entitlements match.
- Evidence: backup configuration, backup logs, restore test record.
