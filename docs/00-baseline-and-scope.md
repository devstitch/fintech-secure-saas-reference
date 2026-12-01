# 00 — Baseline, Scope & Relationship to SecureFlow

## Why a separate repository

The original SecureFlow reference covers the secure-engineering baseline and a healthcare module. FinTech is a different regulatory and data context (payment cards, financial NPI, SOC 2 evidence), so this repository is kept separate to:

- keep **PCI scope** reasoning simple — this codebase never contains healthcare data and is designed so it never contains cardholder data;
- give the FinTech module its own clear API contract, data model, roles and evidence trail;
- let it be shown to FinTech clients on its own.

## What is carried over (platform baseline)

These patterns are copied from the SecureFlow platform and are **not re-specified** here. If they change, change them here deliberately (ADR).

| Platform capability | Behaviour kept |
|---|---|
| Single Next.js app, Route Handlers under `/api`, `withApi()` pipeline | Request ID → headers/CSP → body limits → rate limit → authN → Origin check → strict validation → authZ → transaction + audit → DTO → error contract |
| Server-only boundary | `src/server/**` imports `server-only`; pages read via `src/server/queries`; DTO-only props |
| Central policy | `can()` deny-by-default; 404 for invisible, 403 for forbidden; scoped list queries |
| Sessions & MFA | Hashed session tokens, HttpOnly cookies, TOTP MFA for staff, step-up for sensitive actions, idle timeouts |
| Audit | Append-only, hash-chained audit log; reads of sensitive data audited; fail closed |
| Logging | pino with allowlisted fields and redaction; no request bodies |
| Config | Zod-validated env in one server-only module; boot checks |
| Files, crypto | Field encryption keyring (AES-256-GCM with AAD) for any sensitive field |
| CI | gitleaks, CodeQL/Semgrep, dependency + container scan, security test suite, bundle check |

## What is new

Payments through Stripe (Checkout, Billing, Customer Portal), webhook processing, subscription/entitlement state, Support/Finance/Admin roles, refunds, KYC workflow prototype (mock provider), PCI-scope minimisation, GLBA NPI handling, SOC 2 control/evidence mapping.

## What is deliberately **not** included

Healthcare module and PHI · direct card collection on our pages (no Stripe Elements card fields in Week 3, no custom card forms) · storing card data of any kind · live payment keys · real KYC provider (mock only).

## Project layout

```
fintech-secure-saas-reference/
├── src/
│   ├── middleware.ts                 # request ID, security headers, CSP (Stripe domains allowlisted)
│   ├── app/
│   │   ├── (public)/login, register, pricing, mfa
│   │   ├── (customer)/billing/...    # own subscription, invoices, payment status
│   │   ├── (support)/support/...
│   │   ├── (finance)/finance/...
│   │   ├── (admin)/admin/...
│   │   └── api/
│   │       ├── auth/..., me/...
│   │       ├── billing/{checkout-session,portal-session,subscription,invoices}/route.ts
│   │       ├── webhooks/stripe/route.ts      # raw body, signature verify, inbox insert, fast 2xx
│   │       ├── webhooks/kyc/route.ts
│   │       ├── support/..., finance/..., admin/...
│   │       └── health/route.ts
│   ├── server/                       # import "server-only" everywhere
│   │   ├── config/env.ts · http/ · auth/ · policy/ · audit/ · logging/ · crypto/ · db/
│   │   ├── payments/                 # stripe-client.ts (only place using the Stripe SDK), checkout.ts, portal.ts
│   │   ├── webhooks/                 # verify.ts, inbox.ts, processor.ts, handlers/*.ts, replay.ts
│   │   ├── billing/                  # subscription-state.ts (state machine), entitlements.ts, refunds.ts
│   │   ├── kyc/                      # adapter.ts, mock-provider.ts, workflow.ts
│   │   ├── services/ · repos/ · dto/ · queries/
│   │   └── evidence/                 # exporters for SOC 2-style evidence (role matrix, access list, webhook stats)
│   ├── shared/{schemas,types}/
│   ├── lib/                          # neutral helpers (money formatting, masking display)
│   ├── client/ · components/
│   └── mocks/                        # MSW handlers for component tests only
├── prisma/ · scripts/ · tests/{unit,integration,security,web,e2e}/
└── docker-compose.yml
```
