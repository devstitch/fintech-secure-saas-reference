# F16 — FinTech Security & Misuse Acceptance Criteria (FT-01..FT-30)

Each criterion is an automated test in `tests/security/fintech/` (test names start with the FT ID) plus a manual check with evidence in `docs/qa/ft-test-log.md`. Stripe **test mode** and synthetic data only.

## Fixtures

Customers CU-A (active), CU-B (past_due), CU-C (cancelled) · Support SUP-1 · Finance FIN-1, FIN-2 · Admin ADM-1 · plans starter/pro · Stripe test clock where useful · canaries `NPI-CANARY-NAME`, card-like canary `4000 0000 0000 0002` (a Stripe test number) for leakage scans.

## Payment & PCI scope

| ID | Case | Expected |
|---|---|---|
| FT-01 | Complete a payment with Stripe test cards via hosted Checkout | Card fields only on Stripe's domain; no request from the browser to our origin contains card data (network capture) |
| FT-02 | POST any of our endpoints with a body containing a Luhn-valid card number | 400; security log without the value; nothing stored |
| FT-03 | CSP and script inventory on pricing/checkout-start pages | Only allowlisted scripts; no third-party analytics/tag managers; violation reports go to our endpoint |
| FT-04 | Inspect DB schema and data, Stripe metadata we send | No PAN/CVC/track columns or values; metadata holds internal IDs only |

## Webhooks

| ID | Case | Expected |
|---|---|---|
| FT-05 | Invalid signature, missing header, tampered body, expired timestamp | 400; no inbox row processed; `webhook_signature_invalid` audit; payload not logged |
| FT-06 | Same event delivered twice (and concurrently) | One inbox row; one state change; one audit event; one email |
| FT-07 | Two different events for the same object change | Effects happen once (outbox / target-state dedupe) |
| FT-08 | Events out of order (`subscription.updated` older snapshot after newer) | Final state matches Stripe's current object; stale snapshot ignored |
| FT-09 | DB unavailable during processing | Event stays RETRY; processed after recovery; nothing lost |
| FT-10 | Handler keeps failing | Backoff → DEAD with sanitised error; visible in webhook history; replay (admin, step-up) processes it once |
| FT-11 | Endpoint down during an outage window | Recovery job lists undelivered events from Stripe and processes each once |
| FT-12 | Live-mode event in non-production | Rejected and logged |

## Subscription state

| ID | Case | Expected |
|---|---|---|
| FT-13 | Open `/billing/success?session_id=…` without payment, with another account's session, or replayed | No access granted; page shows "processing" then the true state |
| FT-14 | Tamper with plan/price in the checkout request | Server uses DB price; tampered values rejected (unknown keys → 400) |
| FT-15 | Failed payment (Stripe decline test card / test clock renewal failure) | `GRACE` with banner and email; `SUSPENDED` after grace; recovery on `invoice.paid` |
| FT-16 | Cancel at period end; immediate cancel by Finance; reactivate | States per F05; audit events; no access after end |

## Permissions

| ID | Case | Expected |
|---|---|---|
| FT-17 | CU-A requests CU-B's subscription, invoices, payment display, refund (API + pages) | 404 / Not Found; `access_denied` audited |
| FT-18 | SUP-1 requests finance-only data (invoice amounts history, billing address, reconciliation, invoice download) | 403/404; Support DTO key set excludes these fields |
| FT-19 | SUP-1 or CU-A tries to execute a refund; ADM-1 tries to execute a refund | 403 |
| FT-20 | FIN-1 requests and approves own refund above threshold; without step-up; amount > captured | 403 / 403 STEP_UP_REQUIRED / 400; FIN-2 approval works; idempotent on retry |
| FT-21 | Staff login without MFA reaching any staff endpoint | Blocked until MFA completed |
| FT-22 | User removed or demoted while logged in | Next request denied; session invalid |
| FT-23 | Unauthenticated / wrong-role calls to every staff and admin endpoint | 401 / 403 / 404 as specified; error bodies generic |

## Audit

| ID | Case | Expected |
|---|---|---|
| FT-24 | Every action in F08 §2 performed in the suite | Exactly the expected audit rows (actor, action, resource, time, result) with allowlisted metadata only |
| FT-25 | Tamper with an audit row (superuser in test DB) | `audit:verify` reports it; `sf_app` cannot UPDATE/DELETE |

## Data exposure

| ID | Case | Expected |
|---|---|---|
| FT-26 | Run all flows with canaries; scan app logs, error responses, browser console, emails (mock), audit metadata | No card-like values, no NPI canaries |
| FT-27 | Inspect API responses and RSC payloads per role (incl. admin screens) | Only the role's DTO fields; UI never renders more than the DTO |
| FT-28 | Repo scan: fixtures, snapshots, screenshots, docs | No real card numbers or secrets; only documented Stripe test numbers in Stripe-only contexts |

## Secrets & environments

| ID | Case | Expected |
|---|---|---|
| FT-29 | Start non-production with `sk_live_`/`rk_live_`; production with test key; missing webhook secret | Boot refused; error names the variable, not the value |
| FT-30 | CI: commit a fake `sk_live_…` / `whsec_…` on a throwaway branch | gitleaks fails the build |
