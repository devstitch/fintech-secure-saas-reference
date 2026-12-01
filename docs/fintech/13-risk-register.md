# F13 — Technical Risk Register

Likelihood (1–5) × Impact (1–5). 15+ high, 8–14 medium, ≤ 7 low. Reviewed when a feature, vendor or boundary changes.

| ID | Risk | L | I | Score | Controls | Residual | Evidence |
|---|---|---|---|---|---|---|---|
| R-01 | Card data enters our systems (custom form, API field, support ticket, logs) | 3 | 5 | 15 | Hosted Checkout only, card-pattern guard, redaction, no card fields anywhere, CI PAN scan | 3 | FT-01..FT-04, FT-26 |
| R-02 | E-skimming script on pages that start checkout | 3 | 5 | 15 | Strict CSP, script inventory, SRI, no tag managers on billing pages | 5 | Script inventory, CSP test |
| R-03 | Forged webhook grants access | 3 | 5 | 15 | Signature verification on raw body, 400 on invalid, no processing | 2 | FT-05 |
| R-04 | Duplicate webhook → double activation, credit, email or order | 4 | 4 | 16 | Unique inbox, idempotent handlers, outbox for effects | 3 | FT-06, FT-07 |
| R-05 | Out-of-order events set wrong state | 4 | 3 | 12 | Fetch current object, compare timestamps | 3 | FT-08 |
| R-06 | Lost payment event (DB/API outage) | 3 | 4 | 12 | Inbox before 2xx, retries, dead-letter, recovery from Stripe events list, reconciliation | 3 | FT-09..FT-12 |
| R-07 | Access granted from frontend redirect | 3 | 4 | 12 | Entitlement only from verified server state | 2 | FT-13 |
| R-08 | Price/plan tampering at checkout | 3 | 4 | 12 | Price from server DB only | 2 | FT-14 |
| R-09 | Customer sees another customer's billing data | 3 | 5 | 15 | Account-scoped queries, 404, tests | 3 | FT-17 |
| R-10 | Support sees finance-only data | 3 | 3 | 9 | Role DTOs, tests | 2 | FT-18 |
| R-11 | Unauthorised or fraudulent refund | 3 | 4 | 12 | Finance-only, step-up, dual approval, limits, audit, alerts | 4 | FT-19, FT-20 |
| R-12 | Removed/demoted user keeps access | 3 | 4 | 12 | Session invalidation on change | 2 | FT-22 |
| R-13 | Stripe secret key leak | 2 | 5 | 10 | Restricted key, secret manager, gitleaks, rotation runbook | 3 | FT-29, CI |
| R-14 | Live keys/data in dev or staging | 2 | 5 | 10 | Boot checks, separate accounts, synthetic data | 2 | FT-29, FT-30 |
| R-15 | Developer standing access to production financial data | 3 | 4 | 12 | No standing access, break-glass, reviews | 4 | Access review |
| R-16 | NPI in logs/errors/analytics | 4 | 4 | 16 | Redaction, no bodies, CSP blocks analytics on billing pages, canary tests | 4 | FT-26..FT-28 |
| R-17 | Audit trail incomplete or tampered | 2 | 4 | 8 | Same-transaction audit, hash chain, verify job | 2 | FT-24, FT-25 |
| R-18 | Entitlements drift from Stripe after restore/outage | 3 | 3 | 9 | Reconciliation job | 3 | Reconciliation report |
| R-19 | KYC data over-collected or exposed | 2 | 5 | 10 | Provider-hosted flow, store references only, restricted review queue | 3 | KYC tests |
| R-20 | Customer told about AML/sanctions reasons | 2 | 4 | 8 | Neutral messaging rules | 2 | UI review |
