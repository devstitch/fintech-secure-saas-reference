# FinTech Secure SaaS — Week 3: PCI DSS, GLBA & SOC 2 Readiness (Complete Guide)

A SaaS subscription product built on the SecureFlow platform patterns: customers pay through Stripe-hosted Checkout, access comes only from verified webhooks, Support/Finance/Admin see only what they need, and every financial action is auditable with evidence. This guide holds the whole Week 3 specification in one file.

> Engineering reference, not legal, compliance or audit advice. Stripe test mode and synthetic data only.

## Table of Contents

- **[Part A — Scope, Context & Compliance Boundary](#part-a--scope-context--compliance-boundary)**
  - [Project README](#project-readme)
  - [00 — Baseline, Scope & Relationship to SecureFlow](#00--baseline-scope--relationship-to-secureflow)
  - [F00 — FinTech Context: PCI DSS, Tokenization, GLBA, SOC 2, KYC/AML](#f00--fintech-context-pci-dss-tokenization-glba-soc-2-kycaml)
  - [F01 — Compliance Boundary & Discovery Questions](#f01--compliance-boundary--discovery-questions)
- **[Part B — Data, Payment Architecture & Boundaries](#part-b--data-payment-architecture--boundaries)**
  - [F02 — Financial Data Inventory & Classification](#f02--financial-data-inventory--classification)
  - [F03 — Payment Architecture & PCI-Scope Minimisation](#f03--payment-architecture--pci-scope-minimisation)
  - [F04 — Vendor Boundary Map](#f04--vendor-boundary-map)
  - [F05 — Subscription Lifecycle & Entitlements](#f05--subscription-lifecycle--entitlements)
  - [F06 — Webhook Security & Reliability](#f06--webhook-security--reliability)
- **[Part C — Access, Audit & Operations](#part-c--access-audit--operations)**
  - [F07 — Access Control in a FinTech Product](#f07--access-control-in-a-fintech-product)
  - [F08 — Auditability](#f08--auditability)
  - [F09 — Secrets, Environment Separation & Production Access](#f09--secrets-environment-separation--production-access)
  - [F10 — KYC / AML Awareness & Workflow Prototype](#f10--kyc--aml-awareness--workflow-prototype)
- **[Part D — Compliance Mapping & Evidence](#part-d--compliance-mapping--evidence)**
  - [F11 — GLBA Safeguards Rule → Engineering Support](#f11--glba-safeguards-rule--engineering-support)
  - [F12 — SOC 2 Readiness: Controls → Evidence](#f12--soc-2-readiness-controls--evidence)
  - [F13 — Technical Risk Register](#f13--technical-risk-register)
  - [Evidence Register](#evidence-register)
- **[Part E — Implementation Contract & Tests](#part-e--implementation-contract--tests)**
  - [F14 — API Contract & Data Model](#f14--api-contract--data-model)
  - [F15 — Implementation Rules (P1–P15)](#f15--implementation-rules-p1p15)
  - [F16 — FinTech Security & Misuse Acceptance Criteria (FT-01..FT-30)](#f16--fintech-security--misuse-acceptance-criteria-ft-01ft-30)
- **[Part F — Plan & Decisions](#part-f--plan--decisions)**
  - [Week 3 Plan — FinTech Engineering: PCI DSS, GLBA & SOC 2 Readiness](#week-3-plan--fintech-engineering-pci-dss-glba--soc-2-readiness)
  - [ADR-001: Separate FinTech repository on the SecureFlow platform baseline](#adr-001-separate-fintech-repository-on-the-secureflow-platform-baseline)
  - [ADR-002: Stripe-hosted Checkout + Customer Portal to keep card data out](#adr-002-stripe-hosted-checkout--customer-portal-to-keep-card-data-out)
  - [ADR-003: Webhook inbox, idempotent worker, outbox and recovery](#adr-003-webhook-inbox-idempotent-worker-outbox-and-recovery)
  - [ADR-004: Customer/Support/Finance/Admin roles and refund separation of duties](#adr-004-customersupportfinanceadmin-roles-and-refund-separation-of-duties)
  - [ADR-005: Evidence collection built into the product](#adr-005-evidence-collection-built-into-the-product)
- **[Part G — Checklists](#part-g--checklists)**
  - [Checklist — Adding a Payment / Financial Data Field](#checklist--adding-a-payment--financial-data-field)
  - [Checklist — Webhook Handler Change](#checklist--webhook-handler-change)
  - [Checklist — Vendor Review](#checklist--vendor-review)
  - [Checklist — Production Access Request](#checklist--production-access-request)
  - [Checklist — Evidence Collection](#checklist--evidence-collection)
  - [Checklist — PR Security Review](#checklist--pr-security-review)
- **[Part H — Repository Files](#part-h--repository-files)**
  - [CLAUDE.md](#claudemd)
  - [.env.example](#envexample)
  - [.github/pull_request_template.md](#githubpull_request_templatemd)
  - [.github/CODEOWNERS](#githubcodeowners)

---

# Part A — Scope, Context & Compliance Boundary

## Project README

> **A learning reference implementation, not a certified or production-ready system.**
> Stripe **test mode** only. All data is synthetic. Nothing here is legal, compliance or audit advice.

FinTech Secure SaaS is a SaaS subscription product built to show how a team handles **payment and sensitive financial data**:

- Customers create an account, choose a plan, pay through **Stripe-hosted Checkout**, and get access only after the backend verifies payment through **signed webhooks**.
- Support, Finance and Admin staff see only what their role needs. Card data is masked or absent, refunds are controlled, and every sensitive action is audited.
- The design keeps **raw card data out of our systems**, makes webhook processing **idempotent and retry-safe**, and produces **evidence** a client could use in a PCI, GLBA or SOC 2 review.

The engineering mindset:

> Minimise sensitive data. Minimise access. Minimise compliance scope. Keep critical workflows deterministic and auditable. Make security controls visible and provable.

### What it demonstrates

| Control | Where | Proven by |
|---|---|---|
| Card data never enters our app (hosted Checkout, tokens only) | fintech/03 | FT-01 – FT-04 |
| Vendor boundary: what goes to Stripe, what returns, what we store | fintech/04 | Boundary map + FT-04 |
| Verified, idempotent, retry-safe webhooks | fintech/06 | FT-05 – FT-12 |
| Subscription state driven by the server, never by the redirect | fintech/05 | FT-13 – FT-16 |
| Least-privilege roles: Customer, Support, Finance, Admin | fintech/07 | FT-17 – FT-23 |
| Audit trail for financial and admin actions | fintech/08 | FT-24, FT-25 |
| No payment data in logs, errors, UI or test data | fintech/02 | FT-26 – FT-28 |
| Secrets & environment separation, production access | fintech/09 | FT-29, FT-30 |
| SOC 2 control → evidence mapping | fintech/12 | Evidence register |

### Tech stack

One **Next.js (App Router) + TypeScript** app (UI + Route Handlers), PostgreSQL (Prisma), **Stripe** (Checkout, Billing, Customer Portal, webhooks — test mode), Zod, pino, Vitest, Playwright, Stripe CLI for local webhooks, Docker Compose, GitHub Actions. It reuses the platform patterns from the original SecureFlow reference — see docs/00-baseline-and-scope.md.

### Quick start

```bash
cp .env.example .env              # Stripe TEST keys only — never live keys
docker compose up -d db
npm ci
npx prisma migrate deploy
npm run db:seed                   # synthetic users, plans (demo logins printed locally)
npm run stripe:sync-plans         # creates test-mode Products/Prices
stripe listen --forward-to localhost:3000/api/webhooks/stripe   # copy the whsec_ into .env
npm run dev

npm test · npm run test:security · npm run test:e2e
```

Test cards (e.g. `4242 4242 4242 4242`, decline and authentication cards) come from Stripe's testing documentation and are typed **only into Stripe Checkout**, never into our app.

### Documentation

Start at **docs/README.md**.

### Security

See SECURITY.md.

### License

MIT

## 00 — Baseline, Scope & Relationship to SecureFlow

### Why a separate repository

The original SecureFlow reference covers the secure-engineering baseline and a healthcare module. FinTech is a different regulatory and data context (payment cards, financial NPI, SOC 2 evidence), so this repository is kept separate to:

- keep **PCI scope** reasoning simple — this codebase never contains healthcare data and is designed so it never contains cardholder data;
- give the FinTech module its own clear API contract, data model, roles and evidence trail;
- let it be shown to FinTech clients on its own.

### What is carried over (platform baseline)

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

### What is new

Payments through Stripe (Checkout, Billing, Customer Portal), webhook processing, subscription/entitlement state, Support/Finance/Admin roles, refunds, KYC workflow prototype (mock provider), PCI-scope minimisation, GLBA NPI handling, SOC 2 control/evidence mapping.

### What is deliberately **not** included

Healthcare module and PHI · direct card collection on our pages (no Stripe Elements card fields in Week 3, no custom card forms) · storing card data of any kind · live payment keys · real KYC provider (mock only).

### Project layout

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

## F00 — FinTech Context: PCI DSS, Tokenization, GLBA, SOC 2, KYC/AML

> **Engineering reference, not legal, compliance or audit advice.** It explains vocabulary so engineers can recognise payment and financial-data risk and turn requirements into controls. Which rules apply, which SAQ a merchant files, and whether an incident must be reported are decisions for the client's compliance team, QSA/auditor and counsel — see F01.

### 1. The scenario

FinTech Secure SaaS is a SaaS product with paid subscriptions. A **customer** creates an account, selects a plan, pays with Stripe, receives access, and views their payment/subscription status. **Support**, **Finance** and **Admin** staff view payment status and masked payment information, review subscription state and perform authorised actions. The system keeps **audit history**, **webhook history** and **clear provider boundaries**. A KYC step (mock provider) shows how identity-verification workflows are built.

### 2. PCI DSS vocabulary

| Term | Meaning (engineering view) |
|---|---|
| **PCI DSS** | Security standard for any entity that stores, processes or transmits cardholder data or sensitive authentication data. Current version: **v4.0.1** |
| **PAN** | Primary Account Number — the card number |
| **Cardholder data (CHD)** | PAN, plus cardholder name, expiry date and service code when stored with the PAN |
| **Sensitive authentication data (SAD)** | Full track data, card verification code (CVV/CVC), PINs. **Must never be stored after authorisation** — not even encrypted |
| **CDE** | Cardholder Data Environment — people, processes and systems that store, process or transmit CHD/SAD, plus systems connected to them |
| **PCI scope** | Everything that is in, connected to, or can affect the security of the CDE. Smaller scope = fewer requirements to meet and prove |
| **Tokenization** | Replacing the PAN with a non-sensitive reference (token) that is useless outside the provider |
| **Service provider** | A business that stores, processes or transmits card data for others (e.g. Stripe is validated as a PCI Level 1 service provider) |
| **SAQ** | Self-Assessment Questionnaire. **SAQ A** fits merchants that fully outsource card collection to a validated provider (hosted page / provider iframe); **SAQ A-EP** when the merchant's page can affect the payment page; **SAQ D** when card data passes through merchant systems |
| **ROC** | Report on Compliance — written by a Qualified Security Assessor (QSA) for larger merchants/service providers |
| **AOC** | Attestation of Compliance — the signed statement that accompanies a SAQ or ROC |

Things to remember:
- PCI compliance is **shared**: Stripe is responsible for its environment; the merchant remains responsible for its own, including the pages that send customers to payment.
- In January 2025 the PCI SSC revised **SAQ A**: it removed requirements 6.4.3 and 11.6.1 (payment-page script controls) from the questionnaire and added an **eligibility criterion** — the merchant must confirm its site is not susceptible to attacks from scripts that could affect its e-commerce systems. The requirements themselves remain in PCI DSS. Practical consequence for us: keep a **script inventory and strict CSP** on the pages that start checkout, even with hosted Checkout (F03).
- Using Stripe Checkout/Elements/mobile SDKs typically qualifies a merchant for SAQ A; passing raw card numbers through your own code typically means SAQ D. **The client and its assessor decide the SAQ**; we design to make SAQ A defensible.

### 3. Tokenization in one picture

| Never in our systems | What our app stores instead |
|---|---|
| `4242 4242 4242 4242` (PAN), CVC, full expiry, magnetic stripe/track data, PIN | `cus_…` (Stripe Customer ID), `pm_…` (PaymentMethod ID), `sub_…` (Subscription ID), `pi_…` / `in_…` (PaymentIntent / Invoice IDs), status, amounts, **card brand + last4 + expiry month/year** only if returned by Stripe and needed for display |

Brand/last4 are not PAN, but they are still **financial NPI** — show them only to roles that need them and never log them.

### 4. GLBA (Gramm-Leach-Bliley Act) — engineering view

- GLBA governs how **financial institutions** handle consumers' **nonpublic personal information (NPI)**. The FTC's **Safeguards Rule** (16 CFR Part 314) requires covered non-bank financial institutions to run an information security program with specific elements (qualified individual, risk assessment, access controls, encryption in transit and at rest, MFA, secure development, monitoring/logging, vendor oversight, incident response, change management, data disposal).
- Since **13 May 2024**, covered institutions must notify the FTC as soon as possible and **no later than 30 days** after discovering a "notification event" — unauthorised acquisition of **unencrypted** customer information involving **500 or more consumers**; information counts as unencrypted if the key was also accessed.
- Whether the client is a "financial institution" under GLBA is a **legal question** (lenders, payment/money services, financial advisors, some FinTechs). Engineering assumes NPI may be in scope and designs controls that map to the Safeguards Rule (F11).

Examples of NPI in FinTech products: account and payment information, transaction history, income and eligibility data, application data, identity documents and verification results, any information collected through a financial-service workflow.

### 5. SOC 2 vocabulary

| Term | Meaning |
|---|---|
| **SOC 2** | An AICPA attestation report on a service organisation's controls, issued by a CPA firm |
| **Trust Services Criteria (TSC)** | AICPA's criteria: **Security** (the common criteria — always included), plus optional **Availability**, **Processing Integrity**, **Confidentiality**, **Privacy** |
| **Control** | A specific practice that meets a criterion ("production access requires MFA") |
| **Evidence** | Proof that the control exists and operates (IAM config, access review record, PR approvals, CI logs, restore test record) |
| **Type I** | Design of controls at a point in time |
| **Type II** | Design **and operating effectiveness** over a period (commonly 6–12 months) — needs evidence collected continuously |
| **CPA attestation** | The independent auditor's opinion; DevStitch does not issue it |

The key shift: **a secure system is not enough; you must be able to show evidence that controls exist and are followed** (F12).

### 6. KYC / AML vocabulary (awareness)

| Term | Meaning |
|---|---|
| **KYC** | Know Your Customer — verifying who a customer is |
| **AML** | Anti-Money Laundering — programs to detect and prevent money laundering |
| **CIP** | Customer Identification Program — minimum identity data and verification steps |
| **CDD** | Customer Due Diligence — understanding the customer and risk |
| **Beneficial ownership** | Identifying individuals who own/control a business customer |
| **Identity verification** | Document/selfie/data checks, usually by a vendor |
| **Sanctions screening** | Checking names against sanctions lists |
| **Transaction monitoring** | Detecting suspicious activity patterns |
| **Case management** | Operations workflow for reviewing alerts and exceptions |
| **SAR** | Suspicious Activity Report — filed by the institution; **never disclosed to the customer** |

Our role: integrate and implement the workflow securely, reliably and auditably. The compliance decisions belong to the client's compliance team, their KYC provider and legal advisors (F10).

### 7. Primary references

- PCI SSC — Document library (PCI DSS v4.0.1, SAQs): https://www.pcisecuritystandards.org/document_library/
- PCI SSC — SAQ A updates for merchants: https://blog.pcisecuritystandards.org/important-updates-announced-for-merchants-validating-to-self-assessment-questionnaire-a
- PCI SSC — FAQ on SAQ A eligibility criteria: https://blog.pcisecuritystandards.org/faq-clarifies-new-saq-a-eligibility-criteria-for-e-commerce-merchants
- Stripe — Integration security guide: https://docs.stripe.com/security/guide
- Stripe — Manage webhook endpoints (duplicates, retries, best practices): https://docs.stripe.com/events/manage-webhook-endpoints
- Stripe — Guide to PCI compliance: https://stripe.com/guides/pci-compliance
- FTC — Safeguards Rule, 16 CFR 314.4: https://www.law.cornell.edu/cfr/text/16/314.4
- Federal Register — Safeguards Rule notification amendment (2023): https://www.federalregister.gov/documents/2023/11/13/2023-24412/standards-for-safeguarding-customer-information
- AICPA — 2017 Trust Services Criteria (revised points of focus 2022): https://www.aicpa.org/resources/download/get-the-2017-trust-services-criteria

## F01 — Compliance Boundary & Discovery Questions

Engineering builds controls and produces evidence. The client's compliance team, QSA/auditor, KYC provider and counsel make **compliance determinations**. We translate *business/compliance requirement → engineering requirement* without presenting ourselves as legal or compliance counsel.

### 1. Who decides what

| Topic | Engineering does | Client compliance / QSA / auditor / counsel decides |
|---|---|---|
| PCI scope & SAQ type | Architecture that keeps card data out; script inventory; evidence | Which SAQ/ROC applies; signing the AOC |
| Payment provider | Integrate the chosen provider securely | Provider selection and contracts |
| GLBA applicability | Treat financial data as NPI; map controls to the Safeguards Rule | Whether the client is a financial institution; program ownership ("qualified individual") |
| SOC 2 | Implement controls; collect evidence automatically where possible | Scope (which TSC), auditor, Type I vs II, policies |
| KYC/AML | Secure, auditable workflow; provider integration; statuses | Verification rules, risk thresholds, approvals, SAR decisions |
| Refund policy | Enforce roles, limits, dual approval, audit | Who may refund, limits, customer policy |
| Retention & deletion | Configurable retention, verified deletion | Retention periods (financial records, KYC records) |
| Incidents | Detect, contain, preserve, escalate within the agreed window | Whether it is a reportable event (e.g. FTC notification, card-brand/acquirer notice) |

### 2. Discovery questions (product owner runs these with the client)

#### Payments & PCI
1. Does the application directly handle card data anywhere (web, mobile, phone/support, imports)?
2. Which payment provider is used, and which integration (hosted Checkout, Elements, custom form, mobile SDK)?
3. Are you trying to minimise PCI scope? Which SAQ do you file today, and who is your acquirer/QSA?
4. Who maintains the pages that start checkout, and which third-party scripts run on them?

#### Financial data & GLBA
5. What sensitive financial or customer information does the application store (payment status, invoices, bank details, income, eligibility, identity documents)?
6. Are you a financial institution under GLBA, and who is your designated qualified individual for the information security program?
7. Which vendors receive customer data (payment, KYC, email, analytics, support tools, data warehouse)?

#### SOC 2 & controls
8. Are you already working toward SOC 2? Type I or II? Which Trust Services Criteria? Which auditor/compliance platform?
9. Which controls already exist (MFA, access reviews, change management, backups, incident response, vendor management)?
10. Who currently has production access, and how is it granted, reviewed and removed?

#### Operations
11. Who can issue refunds and change subscriptions? Any amount limits or dual approval?
12. What should support agents be able to see? What must they never see?
13. Is there a compliance/legal advisor defining regulatory requirements? Who is our escalation contact for incidents, and within how many hours?
14. Which parts are expected from the engineering team versus the compliance team?

#### KYC (if applicable)
15. Which KYC provider, which checks (document, selfie, database, sanctions), and which outcomes need manual review?
16. How long must KYC data be retained, and who may view identity documents?

### 3. Decision log

| # | Question | Decision | Decided by (role) | Date | Engineering impact |
|---|---|---|---|---|---|
| D-01 | Integration type | Stripe-hosted Checkout + Customer Portal (default) | Client + engineering | | SAQ A-oriented design |
| D-02 | Refund limits / dual approval threshold | *pending* (default 200.00) | Client finance | | `REFUND_DUAL_APPROVAL_THRESHOLD_CENTS` |
| D-03 | Grace period after failed payment | *pending* (default 7 days) | Client product/finance | | `BILLING_GRACE_PERIOD_DAYS` |
| D-04 | Support visibility of invoices | *pending* | Client compliance | | Support DTO |
| D-05 | KYC provider and retention | *pending* | Client compliance | | KYC adapter, retention policy |
| D-06 | Incident notice window to client | *pending* | Contract | | Runbook SLA |

### 4. Language rules

- "This architecture **supports** SAQ A eligibility", never "we are PCI compliant".
- "We collect evidence **for** SOC 2", never "SOC 2 certified" (SOC 2 is an attestation report, not a certification we grant).
- "**Potential** incident — escalated for determination".
- Never state that a vendor is "compliant"; state its validated status (e.g. Stripe's AOC) and what data flows to it.


---

# Part B — Data, Payment Architecture & Boundaries

## F02 — Financial Data Inventory & Classification

No field may be added without a row here (checklists/payment-data-field.md).

### 1. Classes

| Class | Definition | Handling |
|---|---|---|
| **PCI-Prohibited** | PAN, CVV/CVC, PIN, track data, full card credentials | **Never** enters our systems: not in requests, DB, logs, errors, analytics, tests, screenshots, tickets, chat |
| **Payment-Reference** | Provider IDs: `cus_`, `pm_`, `sub_`, `pi_`, `in_`, `ch_`, `re_`, `evt_`, `cs_` | Store; not secret, but internal — show to staff only where useful |
| **Financial-NPI** | Payment status, amounts, invoices, billing address, card brand/last4/expiry month-year, transaction history, refund history | Role-restricted; masked where possible; audited when viewed by staff; never logged |
| **Identity-NPI** | Legal name, DOB, address, ID document data, KYC results | Field-encrypted where high risk; role-restricted; audited; never logged |
| **Operational** | Plan, entitlement state, webhook processing status | Staff by role |
| **Secret** | Stripe keys, webhook secrets, KYC credentials, DB credentials, encryption keys | Secret manager only (F09) |

### 2. Allowed to store vs never store

| ✅ Allowed (with purpose) | ❌ Never store |
|---|---|
| Stripe Customer ID (`cus_`) — link account to Stripe | Raw PAN (full card number) |
| PaymentMethod ID (`pm_`) reference, if needed | CVV / CVC / CID |
| Subscription ID (`sub_`), status, current period end | PIN or PIN block |
| Invoice / PaymentIntent / Charge IDs, amounts, currency, status, failure code | Magnetic stripe / track / chip data |
| Card **brand, last4, exp month/year** — only from Stripe's API, only for display | Full payment credentials of any kind (bank login, full account + routing for ACH unless via provider tokens) |
| Refund ID (`re_`), amount, reason code, approver | Raw webhook payloads containing NPI beyond what is needed (store the event ID, type, object ID, created time and a minimal projection) |
| Webhook event ID (`evt_`), type, received/processed timestamps, attempts | Stripe API responses dumped wholesale into logs or DB |

Enforcement: request schemas reject any field resembling card data; the logger redacts card-like patterns; CI scans fixtures and snapshots for PAN patterns (Luhn-valid 13–19 digits) and Stripe secret key patterns.

### 3. Field register

| Entity.field | Class | Stored as | Visible to | Logged? |
|---|---|---|---|---|
| `user.email` | Identity-NPI | Plain | Self, Support, Admin | Never |
| `account.legalName`, `account.billingAddress` | Identity-NPI / Financial-NPI | Plain | Self, Support (name), Finance | Never |
| `account.stripeCustomerId` | Payment-Reference | Plain | Finance, Admin | ID allowed in audit, not app logs |
| `subscription.stripeSubscriptionId`, `status`, `planId`, `currentPeriodEnd`, `cancelAtPeriodEnd` | Payment-Reference / Operational | Plain | Self, Support, Finance, Admin | Status allowed |
| `entitlement.state`, `graceUntil` | Operational | Plain | Self, Support, Finance, Admin | Allowed |
| `paymentMethodDisplay.brand`, `last4`, `expMonth`, `expYear` | Financial-NPI | Plain (display only) | Self, Support (brand + last4), Finance | Never |
| `invoice.stripeInvoiceId`, `amountDue`, `amountPaid`, `currency`, `status`, `hostedInvoiceUrl` | Financial-NPI | Plain | Self, Finance; Support: status only | Never (amounts) |
| `payment.failureCode`, `failureMessage` | Financial-NPI | Plain (Stripe codes only) | Self (friendly text), Support, Finance | Code only |
| `refund.stripeRefundId`, `amount`, `reasonCode`, `requestedBy`, `approvedBy` | Financial-NPI | Plain | Finance, Admin | Never (amounts) |
| `webhookEvent.stripeEventId`, `type`, `objectId`, `status`, `attempts`, `lastError` (sanitised) | Operational | Plain | Admin, Finance (read) | IDs allowed |
| `kycCheck.providerRef`, `status`, `reasonCodes` | Identity-NPI | Plain | Self (status), Support (status), Admin/Compliance reviewer | Status only |
| `kycCheck.documentDataEnc` | Identity-NPI (high) | Not stored by default (provider holds it); if stored, field-encrypted | Compliance reviewer only | Never |
| `auditEvent.*` | Internal | Append-only, hash-chained | Admin, Finance (financial events) | N/A |

### 4. Minimum view per role (summary — full matrix in F07)

| Data | Customer | Support | Finance | Admin |
|---|---|---|---|---|
| Own account & subscription | ✔ | Any customer (lookup) | Any | Any |
| Payment status | Own | ✔ | ✔ | ✔ |
| Card brand + last4 | Own | ✔ | ✔ | ✘ (not needed) |
| Invoice amounts & history | Own | Status only | ✔ | ✘ |
| Refunds | Own (status) | ✘ (can request) | ✔ create/approve | ✘ |
| Reconciliation exports | ✘ | ✘ | ✔ | ✘ |
| Webhook history | ✘ | ✘ | Read (financial events) | ✔ (incl. replay) |
| KYC status | Own | Status | Status | Status + review queue |
| Audit log | ✘ | ✘ | Financial events | ✔ |

### 5. Where financial data must never appear

URLs and query strings · page titles · browser storage · client bundles · application logs · error trackers · analytics/session replay · emails beyond what the customer needs · CI logs · test fixtures with real data · screenshots in the repo · tickets/chat · Stripe `metadata` fields (keep metadata to internal IDs only).

## F03 — Payment Architecture & PCI-Scope Minimisation

### 1. The principle

**Keep raw card data out of our application.** The customer types card details only into a Stripe-hosted page. Our systems receive and store references (tokens/IDs) and statuses.

```mermaid
flowchart LR
  subgraph OURS["FinTech Secure SaaS (merchant systems)"]
    UI["Pricing page<br/>(our origin, strict CSP)"]
    API["POST /api/billing/checkout-session"]
    WH["POST /api/webhooks/stripe<br/>verify · inbox"]
    WK["Webhook processor<br/>idempotent handlers"]
    DB[("PostgreSQL<br/>IDs · statuses · masked display")]
    AUD["Audit log"]
  end
  subgraph STRIPE["Stripe (PCI DSS Level 1 service provider)"]
    CO["Stripe Checkout<br/>(hosted page — card entry)"]
    ST["Payments · Billing · Customer Portal"]
  end
  C(("Customer")) --> UI -- "choose plan" --> API
  API -- "create Checkout Session (price from our DB)" --> ST
  API -- "redirect URL" --> C
  C == "card details (never touch our servers)" ==> CO --> ST
  ST -- "signed event (evt_…)" --> WH --> WK
  WK -- "retrieve current state" --> ST
  WK --> DB --> AUD
  CO -- "redirect to success URL (no trust)" --> UI
```

### 2. Where cardholder data could enter — and how we close each door

| Entry point | Risk | Control |
|---|---|---|
| Our pricing/checkout pages | Malicious or compromised script alters the redirect or injects a fake card form (e-skimming) | Strict CSP with Stripe domains only; script inventory with justification; Subresource Integrity for any static third-party script; no third-party analytics/tag managers on billing pages; change detection on page headers/scripts in CI |
| Our API | Client posts card fields to us | Schemas are strict allowlists; a card-pattern guard rejects PAN-like strings anywhere in request bodies (logged as security event without the value) |
| Support channel | Customer pastes a card number into a support ticket or chat | Support UI never has a "card" field; ticket integrations scrub PAN patterns; training note |
| Logs / errors | Stripe objects or request bodies dumped | Never log bodies or Stripe objects; redaction of card-like patterns as a safety net |
| Webhook payloads | Payment objects contain billing details | Verify, then store only a minimal projection; never log the payload |
| Test data | Real cards used "just to try" | Only Stripe test cards, only typed into Stripe Checkout in test mode; CI blocks Luhn-valid PANs in repo |
| Imports/exports | CSV with card data | No card fields in any import/export schema |

### 3. Why our scope stays small (supports SAQ A eligibility)

- Card entry happens on **Stripe Checkout**, served from Stripe's domain; card data goes **directly** from the customer's browser to Stripe.
- Our servers create sessions with **IDs and prices**, receive **tokens/IDs and statuses**, and never receive PAN/CVV.
- Our database contains **no CHD/SAD**; at most brand/last4/expiry month-year for display, retrieved from Stripe.
- Our remaining responsibility: the security of the pages that send customers to Checkout (SAQ A eligibility criterion on scripts), our Stripe credentials, and our webhook endpoint.

The client and its acquirer/QSA decide the validation type; this architecture is designed so SAQ A is defensible.

### 4. Never trust the redirect

The success URL (`/billing/success?session_id=cs_…`) only means "the customer came back". It is **not** proof of payment.

- The success page shows *"Payment received — activating your plan…"* and polls `GET /api/billing/subscription`.
- Access is granted **only** when the backend has processed a **verified webhook** (e.g. `checkout.session.completed` + `invoice.paid` / `customer.subscription.updated` with active status) **or** has retrieved the Checkout Session / Subscription from Stripe with a server-side API call and confirmed status.
- A forged success URL, a replayed session ID, or a session belonging to another customer never grants access (FT-13).

### 5. Checkout Session creation rules

| Rule | Why |
|---|---|
| Price comes from **our DB plan → Stripe Price ID**, never from the client | Prevent price tampering |
| Customer is the **logged-in user's** Stripe Customer (create once, store `cus_`) | Prevent account mix-ups |
| `client_reference_id` = our internal account ID; `metadata` = internal IDs only | Correlate webhooks without PII in metadata |
| Idempotency key on session creation (`checkout:<accountId>:<planId>:<nonce>`) | Double clicks don't create duplicate sessions |
| One active subscription per account (server check) | Prevent duplicate subscriptions |
| `success_url` / `cancel_url` built server-side from `APP_ORIGIN` | No open redirect |

### 6. Customer Portal for card changes

Card updates, payment-method changes and invoice downloads use the **Stripe Customer Portal** (server-created portal session for the logged-in customer). We never build card-update forms.

### 7. CSP for billing pages

Allow only what Stripe's integration security guide lists for Checkout redirect (e.g. `checkout.stripe.com` where needed) and our own origin; `frame-ancestors 'none'`; no `unsafe-inline` scripts; report-only endpoint to detect violations. Keep the CSP and the script inventory in `docs/fintech/script-inventory.md` (created in implementation) as SAQ A eligibility evidence.

## F04 — Vendor Boundary Map

### 1. FinTech Secure SaaS ↔ Stripe

```mermaid
flowchart LR
  subgraph SF["FinTech Secure SaaS"]
    A1["Account (internal ID, email, name)"]
    A2["Plan catalogue (internal) → Stripe Price IDs"]
    A3["Stored: cus_, sub_, in_, pi_, re_, evt_ IDs · statuses · amounts · brand/last4/exp m/y"]
    A4["Never stored: PAN, CVC, PIN, track data, raw payloads"]
  end
  subgraph ST["Stripe"]
    B1["Customer · PaymentMethod (card data)"]
    B2["Checkout · Subscription · Invoice · PaymentIntent · Refund"]
    B3["Events (webhooks)"]
  end
  A1 -- "email, name, internal account ID (metadata)" --> B1
  A2 -- "Price ID, quantity" --> B2
  C(("Customer")) -- "card details (direct to Stripe)" --> B1
  B3 -- "signed events (IDs + object snapshots)" --> A3
  B2 -- "API retrieve: status, amounts, brand/last4" --> A3
```

### 2. The four questions

| Question | Answer |
|---|---|
| **What data goes to Stripe?** | From us: customer email and name (for receipts/invoices), internal account ID in `metadata`, plan Price ID, refund requests (charge/payment ID, amount, reason). From the customer directly: card details (PAN, expiry, CVC), billing address if collected by Checkout |
| **What returns to FinTech Secure SaaS?** | Object IDs (`cs_`, `cus_`, `sub_`, `in_`, `pi_`, `ch_`, `re_`, `evt_`), statuses, amounts, currency, period dates, failure codes, card brand/last4/expiry month-year, hosted invoice URLs |
| **What does FinTech Secure SaaS store?** | IDs, statuses, amounts, plan/entitlement state, minimal display card metadata, webhook event history (ID, type, object ID, timestamps, processing status), refunds with approvers, audit events |
| **What does FinTech Secure SaaS deliberately avoid storing?** | PAN, CVC, PIN, track data, full payment credentials, full webhook payloads, full Stripe API responses, card data in Stripe metadata |

### 3. Responsibility boundary

| Area | Stripe | FinTech Secure SaaS (DevStitch builds; client operates) | Client compliance |
|---|---|---|---|
| Card data collection, storage, tokenisation | ✔ (PCI DSS Level 1 service provider) | Never touches card data | Accepts provider AOC |
| Pages that start checkout (scripts, CSP) | — | ✔ | SAQ eligibility confirmation |
| API keys & webhook secrets | Issues/rotates on request | ✔ store, restrict, rotate | Access reviews |
| Webhook delivery & retries | ✔ (retries for up to 3 days) | ✔ verify, dedupe, process, recover | — |
| Subscription/entitlement logic | Billing engine | ✔ our access decisions | Product policy |
| Refund policy & approvals | Executes refund | ✔ enforce roles, limits, audit | Defines policy |
| Fraud tools (e.g. Radar) | ✔ | Configure, review | Risk appetite |
| Disputes/chargebacks | ✔ process | Surface status to Finance | Response policy |

### 4. Other vendors in the data path

| Vendor | Data | Allowed? | Controls |
|---|---|---|---|
| Hosting / DB / backups | All app data (no CHD) | ✔ under contract | Encryption, IAM, region |
| Email provider | Receipts/notifications | ✔ minimal: no amounts beyond what the customer needs, never card data | Templates reviewed |
| KYC provider (mock here) | Identity data, documents | Only after vendor review | F10 |
| Logging / monitoring / error tracking | Redacted events | ✔ no NPI, no card patterns | Redaction tests |
| Analytics / tag managers / session replay | — | **✘ on billing and staff pages** | CSP blocks |
| Support/ticketing tools | Customer contact | Must not receive card data | PAN scrubbing |

Adding any vendor: checklists/vendor-review.md.

## F05 — Subscription Lifecycle & Entitlements

Stripe is the billing engine; **FinTech Secure SaaS decides access**. Our entitlement state is derived only from verified webhooks or server-side Stripe API reads — never from the browser.

### 1. Entitlement states (ours)

| State | Meaning | Access |
|---|---|---|
| `NONE` | No subscription | Free/limited features only |
| `PENDING_ACTIVATION` | Checkout completed, payment not yet confirmed (e.g. async payment) | No paid features; "activating" message |
| `ACTIVE` | Paid and current | Full plan features |
| `GRACE` | Payment failed; within grace period (`BILLING_GRACE_PERIOD_DAYS`) | Full features + banner to update payment method |
| `SUSPENDED` | Grace period ended unpaid | Paid features off; data kept; banner |
| `CANCELS_AT_PERIOD_END` | Customer cancelled; still paid until period end | Full features until `currentPeriodEnd` |
| `CANCELLED` | Subscription ended | Paid features off |

### 2. Mapping Stripe subscription status → entitlement

| Stripe `subscription.status` | Our entitlement |
|---|---|
| `incomplete` | `PENDING_ACTIVATION` |
| `trialing` | `ACTIVE` (if trials used) |
| `active` (+ `cancel_at_period_end=false`) | `ACTIVE` |
| `active` (+ `cancel_at_period_end=true`) | `CANCELS_AT_PERIOD_END` |
| `past_due` | `GRACE` until `graceUntil`, then `SUSPENDED` |
| `unpaid` | `SUSPENDED` |
| `canceled`, `incomplete_expired` | `CANCELLED` |
| `paused` | `SUSPENDED` |

The mapping is one **pure function** (`src/server/billing/subscription-state.ts`) with a test for every row.

### 3. Events we handle (subscribe to exactly these)

| Event | What we do |
|---|---|
| `checkout.session.completed` | Link `cus_`/`sub_` to the account (by `client_reference_id`), set `PENDING_ACTIVATION` unless the subscription is already active; audit `checkout_completed` |
| `customer.subscription.created` / `.updated` / `.deleted` | Retrieve the subscription from Stripe (current state), apply the mapping, write audit `subscription_created` / `subscription_updated` / `subscription_cancelled` |
| `invoice.paid` | Record invoice; ensure `ACTIVE`; audit `payment_succeeded` |
| `invoice.payment_failed` | Record failure code; set `GRACE` with `graceUntil`; notify customer (no card data); audit `payment_failed` |
| `invoice.payment_action_required` | Notify customer to complete authentication on Stripe's hosted invoice page |
| `charge.refunded` / `refund.updated` | Update refund status; audit `refund_succeeded` / `refund_failed` |
| `charge.dispute.created` | Flag for Finance; audit `dispute_opened` |

### 4. Ordering

Events can arrive late, twice, or out of order. Handlers:
1. Never assume order. For subscription and invoice changes, **retrieve the current object from Stripe** and apply it, rather than applying the event snapshot blindly.
2. Keep `stripeUpdatedAt` / object version per subscription; ignore older snapshots when a newer state is already applied.
3. State transitions are idempotent: applying the same final state twice changes nothing and writes no second "activated" audit event.

### 5. Failed payments, grace and dunning

- `invoice.payment_failed` → `GRACE` (`graceUntil = now + BILLING_GRACE_PERIOD_DAYS`), banner + email "Update your payment method" with a link to the Customer Portal.
- Stripe Smart Retries / dunning settings are configured in Stripe; our app reacts to resulting events.
- A scheduled job moves `GRACE` → `SUSPENDED` after `graceUntil` if no `invoice.paid` arrived (re-checks Stripe before suspending).
- Recovery: `invoice.paid` → `ACTIVE`, banner removed.

### 6. Cancellation

- Customer cancels in our UI (confirmation) → server calls Stripe `cancel_at_period_end=true` → state `CANCELS_AT_PERIOD_END` after the webhook confirms.
- Immediate cancellation and refunds are staff actions (F07).
- Reactivation before period end: server sets `cancel_at_period_end=false`.

### 7. Refunds

Finance-only. Reason code required; amount ≤ captured amount; idempotency key `refund:<invoiceId>:<refundRequestId>` (stable across client retries; FJ0 decision A2/A4); **dual approval** above `REFUND_DUAL_APPROVAL_THRESHOLD_CENTS` (requester ≠ approver); step-up MFA; audit `refund_requested`, `refund_approved`, `refund_created`, `refund_succeeded`/`refund_failed`. Support can *request* a refund (creates a pending request) but cannot execute it.

## F06 — Webhook Security & Reliability

A webhook is not `POST /stripe-webhook → update subscription`. It is an **untrusted, at-least-once, unordered** message that must be **verified, recorded, deduplicated, processed idempotently, retried safely and recoverable**.

### 1. Design

```mermaid
sequenceDiagram
  participant S as Stripe
  participant E as /api/webhooks/stripe
  participant I as webhook_events (inbox)
  participant W as Processor (worker)
  participant A as Stripe API
  participant D as App DB + Audit
  S->>E: POST event (raw body + Stripe-Signature)
  E->>E: verify signature on RAW body (endpoint secret, timestamp tolerance)
  alt invalid signature
    E-->>S: 400 (no processing) + security log (no payload)
  else valid
    E->>I: INSERT (stripe_event_id UNIQUE, type, object_id, created, status=RECEIVED)
    note over I: duplicate evt_ id → unique conflict → already recorded
    E-->>S: 200 quickly
  end
  W->>I: claim next RECEIVED/RETRY (SELECT … FOR UPDATE SKIP LOCKED)
  W->>A: retrieve current object (subscription / invoice)
  W->>D: apply idempotent state change + audit (one transaction)
  W->>I: status=PROCESSED (or RETRY with backoff, or DEAD after N attempts)
```

### 2. Rules

| # | Rule | Why |
|---|---|---|
| W1 | Verify the `Stripe-Signature` header against the **raw, unmodified request body** using the official SDK and the endpoint secret, before anything else | Without verification anyone can POST a fake "payment succeeded" event |
| W2 | Reject invalid signatures with **400**; never process, never log the payload | Stops forged events; 4xx stops pointless retries |
| W3 | Record the event in an **inbox** with a **unique constraint on `stripe_event_id`** before returning 200 | Duplicate deliveries are detected at the database level |
| W4 | Return **2xx quickly**; do the work asynchronously in a worker | Stripe expects a fast response; slow handlers cause timeouts and retries |
| W5 | Handlers are **idempotent**: re-running an event yields the same state and no extra side effects (no second activation, credit, email, invoice, order) | At-least-once delivery and our own retries |
| W6 | Side effects (emails, credits) use an **outbox** keyed by `(event_id, effect)` so each happens once | Duplicate communications |
| W7 | For state, **fetch the current object** from Stripe and compare `updated` timestamps; ignore stale snapshots | Out-of-order events |
| W8 | Some duplicates arrive as **different events for the same object change**; dedupe effects by `(object_id, type, target state)` too | Stripe notes separate Event objects can be generated for the same change |
| W9 | Processing failures → `RETRY` with exponential backoff (max N, e.g. 8 attempts) → `DEAD` (dead-letter) with sanitised error | Temporary DB/API failures must not lose events |
| W10 | **Recovery tooling**: list Stripe events missed during an outage (`delivery_success=false`) and enqueue them; admin replay of a `DEAD` event (step-up, audited) | Outages longer than Stripe's retry window, bugs fixed later |
| W11 | Subscribe the endpoint to **only the event types we handle** | Less load, less data |
| W12 | Webhook route is excluded from session auth and Origin/CSRF checks but **only** accepts POST with a valid signature; optional IP allowlist of Stripe webhook IPs at the edge | Correct exemption without opening a hole |
| W13 | Roll the webhook signing secret periodically and on suspicion; support two secrets during rotation | Secret hygiene |
| W14 | Log: event ID, type, status, attempt, latency, error class — **never** the payload or object fields | No NPI/card metadata in logs |
| W15 | Separate endpoints/secrets per environment (test vs live); the app refuses a live-mode event in non-production | Environment separation |

### 3. Inbox table

`webhook_events`: `id`, `provider` (`stripe`), `stripe_event_id` (unique), `type`, `object_id`, `livemode`, `stripe_created_at`, `received_at`, `status` (`RECEIVED`/`PROCESSING`/`PROCESSED`/`RETRY`/`DEAD`/`IGNORED`), `attempts`, `next_attempt_at`, `last_error` (sanitised code/message), `processed_at`. No payload column (store only fields needed to process; the worker re-fetches the object).

### 4. Webhook history (for staff and evidence)

Admin (full) and Finance (financial event types) can view: event ID, type, object ID, received/processed times, attempts, status, sanitised error. Admin can replay `DEAD` events (step-up, reason, audited). Daily metrics (received, processed, retries, dead) feed the evidence register (F12).

### 5. Local and CI testing

- Local: `stripe listen --forward-to localhost:3000/api/webhooks/stripe` and `stripe trigger <event>`.
- Tests construct signed payloads with the SDK's test header helper and a test secret; invalid-signature, duplicate, out-of-order, failing-DB and retry cases are automated (FT-05 – FT-12).


---

# Part C — Access, Audit & Operations

## F07 — Access Control in a FinTech Product

Same platform rules as before: central `can()`, deny by default, server-side authorization on every request, scoped queries, 404 for invisible resources, role-specific DTOs. **A hidden button is not access control.**

### 1. Roles

| Role | Purpose | MFA |
|---|---|---|
| `CUSTOMER` | Own account, plan, payment status, invoices, payment method (via Stripe Portal), cancellation | Optional (offered) |
| `SUPPORT` | Help customers: identity, masked payment details, payment/subscription status, limited troubleshooting; can **request** (not execute) refunds | Required |
| `FINANCE` | Payment records, invoices, refunds (create/approve), disputes, reconciliation exports | Required + step-up for refunds/exports |
| `ADMIN` | Users/roles, access reviews, webhook operations, configuration, audit — **no routine access to financial details** | Required + step-up |
| Developers | **No production financial-data access** by default (F09) | — |

### 2. Access matrix

| Action / data | Customer | Support | Finance | Admin |
|---|---|---|---|---|
| View own account, plan, entitlement | ✔ | — | — | — |
| Look up a customer (POST search by email/account ID) | ✘ | ✔ (minimal results) | ✔ | ✔ (name + email only) |
| Customer identity (name, email) | Own | ✔ | ✔ | ✔ |
| Billing address | Own | ✘ | ✔ | ✘ |
| Subscription status, plan, period end | Own | ✔ | ✔ | ✔ |
| Payment status + failure reason (friendly) | Own | ✔ | ✔ | ✘ |
| Card brand + last4 + exp month/year | Own | ✔ (brand + last4 only) | ✔ | ✘ |
| Invoice list with amounts | Own | Status/dates only | ✔ | ✘ |
| Download invoice (Stripe hosted URL) | Own | ✘ | ✔ | ✘ |
| Change payment method | Own (Stripe Portal) | ✘ | ✘ | ✘ |
| Cancel at period end | Own | ✔ (on request, reason) | ✔ | ✘ |
| Immediate cancellation | ✘ | ✘ | ✔ (step-up, reason) | ✘ |
| Refund request | ✘ | ✔ (creates pending request) | ✔ | ✘ |
| Refund execute / approve | ✘ | ✘ | ✔ (step-up; dual approval over threshold; requester ≠ approver) | ✘ |
| Disputes | ✘ | ✘ | ✔ | ✘ |
| Reconciliation export | ✘ | ✘ | ✔ (step-up, audited) | ✘ |
| Webhook history | ✘ | ✘ | Read (financial types) | ✔ |
| Webhook replay | ✘ | ✘ | ✘ | ✔ (step-up, reason) |
| KYC status | Own | ✔ | ✔ | ✔ |
| KYC review decision | ✘ | ✘ | ✘ | ✔ (or compliance reviewer role if the client adds one) |
| Users, roles, MFA reset | ✘ | ✘ | ✘ | ✔ (step-up; not own role) |
| Access review export | ✘ | ✘ | ✘ | ✔ |
| Audit log | ✘ | ✘ | Financial events | ✔ |
| Manual entitlement override | ✘ | ✘ | ✘ | ✔ (step-up, reason, expiry; flagged "manual override") |

### 3. Rules

1. **Isolation by account**: customers see only their own account; every customer-facing query is scoped by the session's account ID; IDs from the client are never trusted.
2. **Support sees less than Finance**: Support DTO excludes amounts history, billing address, invoice downloads, refund execution, exports.
3. **Separation of duties**: refunds above threshold need two different Finance users; Admin cannot execute refunds; Finance cannot change roles.
4. **Step-up** (password + TOTP within 5 minutes) for refunds, immediate cancellation, exports, role changes, webhook replay, manual overrides.
5. **Removed or demoted users lose access immediately**: sessions invalidated on role change/deactivation.
6. **Authorization failures don't leak**: 404 for resources the user cannot see (e.g. another customer's invoice), generic 403 messages for actions.
7. **Admin "elevated access"** to financial details is not a routine feature; if the client requires it, implement as time-boxed elevated access with reason and audit (like emergency access in the healthcare module).

Decision record: ADR-004

## F08 — Auditability

Important financial and administrative actions leave a reliable trail that answers: **who** did it, **what** they did, **to which resource**, **when**, and **whether it succeeded** — without copying unnecessary sensitive data into the audit record.

### 1. Event structure

```
id · at (timestamp) · actorType (user | system | stripe_webhook | job) · actorId · actorRole
action · resourceType · resourceId · result (success | failure | denied)
metadata (allowlisted keys only: reasonCode, stripeObjectId, amountCents for refunds, previousState, newState, requestId, eventId)
ip · requestId · prevHash · hash
```

Example:

```
actor: user 3f2a… (FINANCE) · action: refund_created · resource: payment pi_… · at: 2026-12-03T10:41:12Z
result: success · metadata: { refundId: re_…, amountCents: 1500, reasonCode: "duplicate", approvedBy: user 91bc… }
```

Never in audit metadata: card data (even last4), full billing address, KYC document data, free-text notes containing customer data, raw Stripe objects.

### 2. Action catalogue

| Category | Actions |
|---|---|
| Subscriptions | `checkout_session_created`, `checkout_completed`, `subscription_created`, `subscription_updated`, `subscription_cancel_requested`, `subscription_cancelled`, `subscription_reactivated`, `entitlement_changed`, `entitlement_manual_override` |
| Payments | `payment_succeeded`, `payment_failed`, `payment_action_required`, `dispute_opened` |
| Refunds | `refund_requested`, `refund_approved`, `refund_rejected`, `refund_created`, `refund_succeeded`, `refund_failed` |
| Webhooks | `webhook_signature_invalid`, `webhook_dead_lettered`, `webhook_replayed` |
| Access & admin | `login_success`, `login_failure`, `mfa_*`, `step_up_success`, `role_changed`, `user_deactivated`, `admin_access` (elevated/sensitive admin view), `access_review_exported` |
| Data access | `customer_lookup` (query HMAC + result count), `financial_details_viewed` (staff viewing a customer's billing details), `reconciliation_exported` |
| KYC | `kyc_submitted`, `kyc_status_changed`, `kyc_manual_review_decided` |
| Denials | `access_denied` (attempted action) |

### 3. Integrity

Carried from the platform: append-only (DB privileges), hash chain (`prevHash`/`hash`), `npm run audit:verify`, daily anchor stored outside the DB. Audit writes for state changes happen in the same transaction as the change; staff reads of financial details are audited before data is returned.

### 4. Answering the Friday question

For any sensitive action we can show: the audit row (actor, action, resource, time, result), the related webhook inbox row (for payment events), the Stripe object ID to cross-check in the Stripe dashboard, and chain verification status — with no card data or unnecessary NPI exposed.

## F09 — Secrets, Environment Separation & Production Access

### 1. Secrets

| Secret | Where it lives | Rules |
|---|---|---|
| Stripe secret key | Secret manager → env at runtime | Use a **restricted key** (`rk_`) with only needed permissions (Checkout Sessions, Customers, Subscriptions, Invoices read, Refunds write, Billing Portal sessions, Events read); never a full secret key in app config if avoidable; never in frontend |
| Stripe webhook signing secret (`whsec_`) | Secret manager | One per endpoint/environment; rolled periodically; two accepted during rotation |
| DB credentials, encryption keys, KYC credentials | Secret manager | Least privilege; per environment |
| Publishable key | Not needed for hosted Checkout redirect | If added later (Elements), it is public by design — still never mix test/live |

**Never** in: frontend code or bundles · Git (including history) · screenshots · ClickUp/Jira/Slack/Pumble/chat · logs · test data · client messages · Stripe metadata.

CI and pre-commit: gitleaks rules for `sk_live_`, `rk_live_`, `sk_test_`, `rk_test_`, `whsec_` and generic high-entropy secrets; push protection on the repo.

### 2. Environment separation

| Environment | Stripe | Data | Keys |
|---|---|---|---|
| Local | Test mode + Stripe CLI forwarding | Synthetic seed | Developer's own test keys/restricted key |
| CI | Test mode signatures generated in tests; no network calls to Stripe in unit tests | Fixtures | Generated per run |
| Staging | Test mode (separate Stripe account or sandbox) | Synthetic | Staging-only secrets |
| Production | Live mode | Real | Live secrets — accessible only to the deployment platform |

Boot checks: outside production the app **refuses** `sk_live_`/`rk_live_` keys and live-mode webhook events (`livemode=true`); in production it refuses test keys. Production customer data is never copied to lower environments.

### 3. Production access

- Least privilege; MFA everywhere; individual accounts — **no shared accounts**.
- Separate production credentials; developers have **no standing access** to production data or the live Stripe dashboard.
- Stripe dashboard roles: Finance users get the minimum Stripe role needed (e.g. refund analyst / view-only); Admin manages team membership; developers use test mode only.
- Controlled DB access through a time-boxed, approved, recorded session (same runbook as the healthcare module's production-access process); queries logged.
- Temporary elevated access expires automatically; access is removed on role change or departure the same day.
- **Quarterly access review**: export users/roles from the app, Stripe team, cloud IAM and DB roles; reviewer signs off; record stored as evidence (F12).

### 4. Backup & recovery thinking

- Daily DB backups + point-in-time recovery; encrypted; restore tested quarterly into an isolated environment with verification queries (subscription counts, entitlement consistency vs Stripe, audit chain verify).
- **Stripe is the source of truth for payments**: after a restore, run the reconciliation job (list Stripe subscriptions/invoices since the restore point and re-apply via the same idempotent handlers) so entitlements match.
- Evidence: backup configuration, backup logs, restore test record.

## F10 — KYC / AML Awareness & Workflow Prototype

We are **not** KYC/AML experts. We build the software workflow — secure, reliable and auditable — and integrate the provider. The client's compliance team, their KYC provider and legal advisors define the rules and make decisions.

### 1. Workflow (prototype with a mock provider)

```mermaid
stateDiagram-v2
  [*] --> NOT_STARTED
  NOT_STARTED --> SUBMITTED: customer submits identity info (provider-hosted flow)
  SUBMITTED --> PENDING: provider accepted the request
  PENDING --> APPROVED: provider result = pass
  PENDING --> FAILED: provider result = fail
  PENDING --> MANUAL_REVIEW: provider result = review / sanctions hit
  MANUAL_REVIEW --> APPROVED: reviewer decision (reason)
  MANUAL_REVIEW --> FAILED: reviewer decision (reason)
  FAILED --> SUBMITTED: retry allowed by policy
```

| Step | Engineering control |
|---|---|
| Collect identity data | Prefer the **provider-hosted** flow/SDK so documents and selfies go to the provider, not our servers |
| Provider result | Signed provider webhook → same inbox/idempotency pattern as Stripe (F06) |
| Store | Provider reference, status, reason codes, timestamps. **Not** document images or raw data by default |
| Gate features | Which features require `APPROVED` is a client policy decision (e.g. payouts) — implemented as an entitlement check |
| Manual review | Admin/compliance-reviewer queue with reason codes and decision notes; audited `kyc_manual_review_decided` |
| Customer messaging | Neutral status ("verification pending / needs more information"); never reveal sanctions hits or internal risk reasons; **never** tell a customer about a SAR |
| Retention | KYC records retained per client policy/regulation (decision D-05); deletion workflow when allowed |

### 2. Terms (quick reference)

KYC · AML · CIP · CDD · beneficial ownership · identity verification · sanctions screening · transaction monitoring · case management · SAR — definitions in F00 §6.

### 3. Vendor review before a real provider

Data sent and returned, storage location/region, retention and deletion, subprocessor list, webhook signing, SDK script implications for our CSP, contract and responsibility split. Use checklists/vendor-review.md.


---

# Part D — Compliance Mapping & Evidence

## F11 — GLBA Safeguards Rule → Engineering Support

This maps the elements of the FTC Safeguards Rule (16 CFR 314.4) to what FinTech Secure SaaS provides. It **supports** a client's information security program; it is not a compliance attestation. Whether GLBA applies to the client is a legal determination.

| Safeguards Rule element (314.4) | Engineering support in FinTech Secure SaaS | Evidence |
|---|---|---|
| (a) Qualified individual oversees the program | Client role; we provide reports and escalation paths | Decision log D-06 |
| (b) Written risk assessment | Technical risk register (F13) as input | Risk register, review dates |
| (c)(1) Access controls, least privilege | Roles, scoped queries, step-up, separation of duties (F07) | Role matrix export, FT-17..FT-23 |
| (c)(2) Inventory of data, systems, personnel | Data inventory (F02), vendor map (F04) | Docs + evidence register |
| (c)(3) Encryption in transit and at rest | TLS everywhere; managed storage encryption; field encryption for high-risk NPI | Config checks, FT-29 |
| (c)(4) Secure development practices | PR review, CI security checks, threat modelling | PRs, CI runs |
| (c)(5) Multi-factor authentication | MFA for staff; offered to customers | MFA config, FT-21 |
| (c)(6) Secure disposal of customer information | Retention policy + deletion job (client sets periods) | Deletion records |
| (c)(7) Change management | Branch protection, required reviews, deploy records | GitHub settings, deploy log |
| (c)(8) Monitor and log user activity, detect unauthorised access | Audit log, alerts (refund spikes, bulk lookups, repeated denials) | Audit samples, alert config |
| (d) Regular testing (continuous monitoring or annual pen test + vulnerability scans) | Security test suite in CI, dependency/container scans; pen test is a client/organisation decision | CI history |
| (e) Staff training | Docs, learning notes (organisation) | Training records |
| (f) Oversee service providers | Vendor boundary map, vendor review checklist | Vendor reviews |
| (g) Evaluate and adjust the program | Weekly/release reviews, ADRs | Review reports |
| (h) Written incident response plan | Escalation runbook (below) | Runbook |
| (i) Report to the board (annually) | Organisational | — |
| (j) Notify the FTC of notification events (≥ 500 consumers, unencrypted, ≤ 30 days) | Detection, scoping queries (how many consumers, which data, encrypted or not, key exposure), fast escalation | Incident record |

### Incident escalation runbook (engineering part)

1. **Contain**: revoke/rotate keys (Stripe restricted key, webhook secret), disable affected accounts/features, block abusive IPs.
2. **Preserve**: audit rows with chain hashes, webhook inbox rows, logs, deploy history, snapshots.
3. **Scope** with queries: which accounts, which fields, encrypted or not, whether encryption keys were exposed.
4. **Escalate** to the DevStitch security lead and the client's qualified individual/compliance contact within the agreed window (D-06). Card-data concerns also go to the client's acquirer/Stripe per contract — the client decides.
5. Say "potential incident". Engineering does not decide whether it is a notification event or which notices are required.

## F12 — SOC 2 Readiness: Controls → Evidence

> A secure system is not enough. A company may also need **evidence** that security controls exist and are being followed.

SOC 2 reports are issued by a CPA firm against the AICPA Trust Services Criteria. **Security** (common criteria) is always in scope; Availability, Processing Integrity, Confidentiality and Privacy are added when relevant. Type I looks at design at a point in time; Type II at operating effectiveness over a period — which means evidence must be **generated continuously**, not assembled the week before the audit.

### 1. Control → evidence register

| ID | Control | TSC area | Evidence (where it comes from) | Automated? |
|---|---|---|---|---|
| C-01 | Production access is limited to named individuals with MFA | Security (logical access) | Cloud IAM export, DB role list, Stripe team list, MFA settings screenshot/export, quarterly access-review record | Export script + signed review |
| C-02 | Access is reviewed quarterly and removed on role change/departure | Security | `npm run evidence:access-review` output, reviewer sign-off, offboarding tickets | Partly |
| C-03 | All production changes are reviewed and tested | Security (change management) | GitHub PRs with approvals, branch-protection settings, CI results, deployment records | Yes |
| C-04 | Security tests run on every change | Security | CI runs for `test:security` (FT suite), CodeQL, dependency and secret scans | Yes |
| C-05 | Secrets are stored in a secret manager and never in code | Security | Secret-manager inventory, gitleaks CI history, push-protection setting | Yes |
| C-06 | Card data never enters our systems | Security / Confidentiality | Architecture doc, CSP + script inventory, FT-01..FT-04 results, DB schema (no card fields), log scans | Yes |
| C-07 | Payment webhooks are verified and processed exactly once | Processing Integrity | Webhook tests FT-05..FT-12, inbox metrics (received/processed/dead), sample audit trail | Yes |
| C-08 | Subscription access matches Stripe's billing state | Processing Integrity | Daily reconciliation job report (mismatches = 0 or explained) | Yes |
| C-09 | Refunds require Finance role, step-up and dual approval above threshold | Security / Processing Integrity | Policy code + tests FT-19, FT-20, audit samples of refunds with approvers | Yes |
| C-10 | Sensitive financial actions are audited and the log is tamper-evident | Security (monitoring) | Audit samples, `audit:verify` daily result, anchor files | Yes |
| C-11 | Production data is backed up and restorable | Availability | Backup configuration, backup logs, quarterly restore test record | Partly |
| C-12 | Environments are separated; live keys never outside production | Security / Confidentiality | Boot-check tests FT-29, env inventory, Stripe test/live separation | Yes |
| C-13 | Vendors that receive customer data are reviewed | Security (vendor management) | Vendor map, completed vendor reviews, Stripe AOC/SOC reports on file (client) | Manual |
| C-14 | Incidents are escalated per runbook | Security (incident response) | Runbook, incident records, tabletop exercise notes | Manual |
| C-15 | No sensitive data in logs | Confidentiality | Canary/log-scan tests FT-26..FT-28, redaction config | Yes |

### 2. Evidence register

`docs/evidence/register.md` lists every evidence item: control ID, what, where stored, how produced (script/manual), frequency, owner role, last collected. `npm run evidence:collect` produces dated exports into `evidence-exports/` (git-ignored; uploaded to the client's evidence store or compliance platform), e.g.:

- `role-matrix-<date>.csv` (from policy definitions)
- `users-and-roles-<date>.csv` (app users, roles, MFA status — no NPI beyond names/emails as required)
- `webhook-metrics-<date>.json`
- `audit-verify-<date>.json`
- `ci-security-runs-<date>.json` (via GitHub API)

### 3. Three examples for Friday

| Control | Evidence |
|---|---|
| Production access requires MFA | IAM/MFA configuration export + quarterly access review record |
| All production deployments are reviewed | GitHub PR with reviewer approval + CI results + deployment record |
| Production data is backed up | Backup configuration + backup logs + restore test record |

## F13 — Technical Risk Register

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

## Evidence Register

One row per evidence item. Exports are stored outside the repository (client evidence store / compliance platform). Never include card data; keep NPI to the minimum the control needs.

| Control | Evidence item | How produced | Frequency | Owner role | Last collected | Location |
|---|---|---|---|---|---|---|
| C-01 | Production IAM / DB roles / Stripe team list + MFA settings | Cloud/Stripe exports + `evidence:access-review` | Quarterly | Architecture reviewer | | |
| C-02 | Access review sign-off + removals | Review record | Quarterly | Architecture reviewer | | |
| C-03 | PR approvals, branch protection, deploy records | GitHub API export | Monthly | Server workstream | | |
| C-04 | CI security runs (FT suite, CodeQL, scans) | `evidence:collect` | Monthly | Server workstream | | |
| C-05 | Secret manager inventory, gitleaks history, push protection | Exports | Quarterly | Server workstream | | |
| C-06 | Architecture doc, CSP + script inventory, FT-01..FT-04 results, schema check | Docs + CI | Per release | Architecture reviewer | | |
| C-07 | Webhook metrics, FT-05..FT-12 results | `evidence:collect` | Monthly | Server workstream | | |
| C-08 | Reconciliation report | Daily job | Daily (summarised monthly) | Finance | | |
| C-09 | Refund audit samples with approvers, FT-19/FT-20 | Audit export | Monthly | Finance | | |
| C-10 | `audit:verify` results, anchors | Daily job | Daily | Server workstream | | |
| C-11 | Backup config, backup logs, restore test record | Exports + record | Quarterly | Operations | | |
| C-12 | Env inventory, FT-29 results | Docs + CI | Per release | Architecture reviewer | | |
| C-13 | Vendor reviews | Checklist | On change | Product owner | | |
| C-14 | Runbook, incident records, tabletop notes | Docs | Semi-annual | Product owner | | |
| C-15 | Log-scan results FT-26..FT-28, redaction config | CI | Per release | QA | | |


---

# Part E — Implementation Contract & Tests

## F14 — API Contract & Data Model

All endpoints use the platform `withApi()` pipeline, error contract, strict schemas and role DTOs. **An endpoint exists only if it is listed here.** Staff reads of a customer's financial details write an audit event before data is returned.

### 1. Endpoints

| Method & path | Purpose | Allowed | Audit |
|---|---|---|---|
| `POST /api/auth/register` · `login` · `logout` · `mfa/*` · `step-up` | Platform auth | As platform | As platform |
| `GET /api/me` | Current user, role, idle timeout | Authenticated | — |
| `GET /api/plans` | Public plan catalogue (name, features, display price) | Public | — |
| `POST /api/billing/checkout-session` | Body `{planId}` → server creates Stripe Checkout Session for the caller's account; returns redirect URL | Customer (no active subscription) | `checkout_session_created` |
| `GET /api/billing/subscription` | Own entitlement + subscription status + masked card | Customer | — |
| `GET /api/billing/invoices` | Own invoices (amount, status, date, hosted URL) | Customer | — |
| `POST /api/billing/portal-session` | Stripe Customer Portal session for own customer | Customer | `billing_portal_opened` |
| `POST /api/billing/cancel` · `/reactivate` | Cancel at period end / undo | Customer (own) | `subscription_cancel_requested` / `subscription_reactivated` |
| `POST /api/webhooks/stripe` | Verify → inbox → 200 | **Stripe signature only** (no session, no Origin check) | `webhook_signature_invalid` on failure |
| `POST /api/webhooks/kyc` | Verify → inbox → 200 | Provider signature only | as above |
| `POST /api/support/customers/search` | Body `{email?|accountId?}` → minimal results | Support, Finance, Admin | `customer_lookup` (query HMAC, count) |
| `GET /api/support/customers/[id]` | Support view: identity, subscription status, payment status, brand+last4, KYC status | Support | `financial_details_viewed` |
| `POST /api/support/customers/[id]/cancel` | Cancel at period end on customer's behalf (reason) | Support, Finance | `subscription_cancel_requested` |
| `POST /api/support/customers/[id]/refund-requests` | Create pending refund request (reason) | Support, Finance | `refund_requested` |
| `GET /api/finance/customers/[id]` | Finance view incl. invoices, amounts, billing address | Finance | `financial_details_viewed` |
| `GET /api/finance/payments` | Payments/invoices list (filters, page ≤ 100) | Finance | `financial_details_viewed` (list) |
| `GET /api/finance/refund-requests` · `POST .../[id]/approve` · `/reject` | Refund queue; approve executes the refund via Stripe (idempotency key) | Finance (step-up; requester ≠ approver over threshold) | `refund_approved` / `refund_created` / `refund_rejected` |
| `POST /api/finance/customers/[id]/cancel-now` | Immediate cancellation (reason) | Finance (step-up) | `subscription_cancelled` |
| `GET /api/finance/disputes` | Disputes list | Finance | — |
| `POST /api/finance/exports/reconciliation` | Generate reconciliation CSV (IDs, amounts, statuses; no card data) | Finance (step-up) | `reconciliation_exported` |
| `GET /api/admin/webhooks` | Webhook history (ID, type, object, status, attempts, sanitised error) | Admin; Finance read (financial types) | — |
| `POST /api/admin/webhooks/[id]/replay` | Re-enqueue a DEAD event (reason) | Admin (step-up) | `webhook_replayed` |
| `POST /api/admin/webhooks/recover` | Fetch undelivered events from Stripe for a time window and enqueue | Admin (step-up) | `webhook_recovery_run` |
| `GET /api/admin/users` · `PATCH /api/admin/users/[id]` · `POST .../mfa-reset` | Users/roles (step-up; not self) | Admin | `role_changed`, `user_deactivated`, `mfa_reset` |
| `POST /api/admin/accounts/[id]/entitlement-override` | Time-boxed manual override (reason, expiry) | Admin (step-up) | `entitlement_manual_override` |
| `GET /api/admin/audit` | Audit explorer | Admin; Finance (financial actions) | — |
| `POST /api/admin/evidence/access-review` | Export users/roles/MFA for access review | Admin (step-up) | `access_review_exported` |
| `GET /api/kyc/status` · `POST /api/kyc/start` | Own KYC status; start provider-hosted flow | Customer | `kyc_submitted` |
| `GET /api/admin/kyc/reviews` · `POST .../[id]/decision` | Manual review queue | Admin | `kyc_manual_review_decided` |
| `GET /api/health` | Liveness | Public | — |

### 2. Schemas (all `.strict()`)

```ts
CheckoutSessionReq = { planId: uuid }                       // price resolved server-side
CustomerSearch     = { email?: email, accountId?: uuid }    // exactly one
RefundRequest      = { invoiceId: uuid, amountCents: int > 0, reasonCode: enum(duplicate,fraudulent,requested_by_customer,service_issue), note?: str(..300) }
CancelReq          = { reasonCode: enum(...), note?: str(..300) }
EntitlementOverride= { state: enum(ACTIVE,SUSPENDED), reason: str(20..300), expiresAt: datetime (≤ 30 days) }
WebhookReplay      = { reason: str(10..300) }
// A card-pattern guard runs on every JSON body: any Luhn-valid 13–19 digit sequence → 400 + security log (no value)
```

### 3. Data model (Prisma sketch)

```prisma
enum Role { CUSTOMER SUPPORT FINANCE ADMIN }
enum Entitlement { NONE PENDING_ACTIVATION ACTIVE GRACE SUSPENDED CANCELS_AT_PERIOD_END CANCELLED }

model Account { id String @id @default(uuid()) ownerUserId String @unique legalName String
  billingAddress Json? stripeCustomerId String? @unique entitlement Entitlement @default(NONE)
  graceUntil DateTime? overrideState Entitlement? overrideExpiresAt DateTime? version Int @default(1)
  createdAt DateTime @default(now()) updatedAt DateTime @updatedAt }

model Plan { id String @id @default(uuid()) code String @unique name String stripePriceId String @unique
  amountCents Int currency String interval String active Boolean @default(true) }

model Subscription { id String @id @default(uuid()) accountId String stripeSubscriptionId String @unique
  planId String stripeStatus String cancelAtPeriodEnd Boolean currentPeriodEnd DateTime
  stripeUpdatedAt DateTime createdAt DateTime @default(now()) updatedAt DateTime @updatedAt }

model PaymentMethodDisplay { accountId String @id brand String last4 String expMonth Int expYear Int
  stripePaymentMethodId String updatedAt DateTime @updatedAt }   // display only, from Stripe API

model Invoice { id String @id @default(uuid()) accountId String stripeInvoiceId String @unique
  stripePaymentIntentId String? amountDueCents Int amountPaidCents Int currency String status String
  failureCode String? hostedInvoiceUrl String? periodStart DateTime periodEnd DateTime createdAt DateTime @default(now()) }

model RefundRequest { id String @id @default(uuid()) accountId String invoiceId String amountCents Int
  reasonCode String note String? status String requestedById String approvedById String?
  stripeRefundId String? @unique idempotencyKey String @unique createdAt DateTime @default(now()) decidedAt DateTime? }

model WebhookEvent { id String @id @default(uuid()) provider String stripeEventId String @unique
  type String objectId String livemode Boolean stripeCreatedAt DateTime receivedAt DateTime @default(now())
  status String attempts Int @default(0) nextAttemptAt DateTime? lastError String? processedAt DateTime? }

model OutboxEffect { id String @id @default(uuid()) eventId String effect String
  status String createdAt DateTime @default(now()) @@unique([eventId, effect]) }

model KycCheck { id String @id @default(uuid()) accountId String providerRef String @unique
  status String reasonCodes String[] reviewerId String? decisionNote String? createdAt DateTime @default(now()) updatedAt DateTime @updatedAt }

model AuditEvent { id String @id @default(uuid()) at DateTime @default(now()) actorType String actorId String?
  actorRole Role? action String resourceType String resourceId String? accountId String? result String
  metadata Json ip String? requestId String? prevHash String hash String @unique
  @@index([accountId, at]) @@index([actorId, at]) }
```

No table has a column for PAN, CVC, PIN, track data or raw webhook payloads (FT-04 checks the schema).

### 4. Seed (synthetic)

Customers `CU-A` (active), `CU-B` (past_due), `CU-C` (cancelled) with `@example.test` emails; `SUP-1`; `FIN-1`, `FIN-2` (for dual approval); `ADM-1`; plans `starter`, `pro`; Stripe objects created in **test mode** by `npm run stripe:sync-plans` and the seed script.

## F15 — Implementation Rules (P1–P15)

Platform rules (server-only boundary, `withApi()`, central policy, DTOs, audit, logging, secrets) apply as in 00-baseline-and-scope.md. These add the payment/FinTech rules. Every PR is reviewed against them.

| Rule | Requirement |
|---|---|
| **P1** | No card data in our systems: no request field, column, log, fixture, snapshot or metadata may hold PAN, CVC, PIN or track data. Card entry only on Stripe-hosted pages. |
| **P2** | Only `src/server/payments/stripe-client.ts` imports the Stripe SDK; only server code calls Stripe; the secret key never reaches the client. |
| **P3** | Checkout Sessions are created server-side with the price from our DB, the caller's own Stripe Customer, internal IDs in metadata, and an idempotency key. |
| **P4** | Access is granted only from **verified server state** (processed webhook or server-side Stripe read) — never from the success redirect or client claims. |
| **P5** | The Stripe webhook verifies the signature on the **raw body** before any other work; invalid → 400, no processing, no payload in logs. |
| **P6** | Every webhook is recorded in the inbox (unique `stripe_event_id`) before 2xx; processing happens in the worker. |
| **P7** | Handlers are idempotent and order-tolerant (fetch current object, compare timestamps); side effects go through the outbox (once per event/effect). |
| **P8** | Failures retry with backoff and end in a dead-letter state with a sanitised error; recovery and replay tools exist and are audited. |
| **P9** | Every Stripe write call (refund, cancel, session create) uses an idempotency key derived from our own request ID. |
| **P10** | Role DTOs per F07: Support never receives finance-only fields; Admin never receives financial details by default; customers only their own account. |
| **P11** | Refunds: Finance only, step-up, reason code, amount ≤ captured, dual approval above threshold (requester ≠ approver), audited at every step. |
| **P12** | Audit every financial and admin action in the same transaction; staff reads of a customer's financial details audited before return; no card data or unnecessary NPI in metadata. |
| **P13** | Live keys and live events are refused outside production; test keys refused in production; separate webhook secrets per environment. |
| **P14** | No analytics, tag managers or unreviewed third-party scripts on billing or staff pages; CSP allowlists only Stripe domains required for Checkout; script inventory kept current. |
| **P15** | Every control has a test with its FT ID; evidence-producing scripts are kept working (they are part of the product). |

### PR checklist additions

- [ ] Does any new field, log line, fixture or Stripe metadata contain or resemble card data? (P1)
- [ ] Does access depend on anything the browser says (redirect, query param, client state)? (P4)
- [ ] Webhook changes: signature on raw body, inbox first, idempotent, order-tolerant, retry-safe? (P5–P8)
- [ ] Stripe write calls have idempotency keys? (P9)
- [ ] Role views unchanged or updated in F07 and tested? (P10)
- [ ] Financial/admin actions audited without sensitive metadata? (P12)
- [ ] New scripts on billing/staff pages? Script inventory + CSP updated? (P14)
- [ ] FT test IDs covered: ______

### Anti-patterns to reject

```ts
// ✘ trusting the redirect
if (searchParams.get("success") === "true") await grantAccess(accountId);

// ✘ price from the client
stripe.checkout.sessions.create({ line_items: [{ price: body.priceId, quantity: 1 }] });

// ✘ parsing before verifying (breaks signature verification and trusts unverified data)
const event = await request.json();  updateSubscription(event.data.object);

// ✘ non-idempotent side effect
await sendWelcomeEmail(user);  await grantCredits(user, 100);   // on every delivery

// ✘ logging payment objects
logger.info({ invoice }, "invoice paid");
```

## F16 — FinTech Security & Misuse Acceptance Criteria (FT-01..FT-30)

Each criterion is an automated test in `tests/security/fintech/` (test names start with the FT ID) plus a manual check with evidence in `docs/qa/ft-test-log.md`. Stripe **test mode** and synthetic data only.

### Fixtures

Customers CU-A (active), CU-B (past_due), CU-C (cancelled) · Support SUP-1 · Finance FIN-1, FIN-2 · Admin ADM-1 · plans starter/pro · Stripe test clock where useful · canaries `NPI-CANARY-NAME`, card-like canary `4000 0000 0000 0002` (a Stripe test number) for leakage scans.

### Payment & PCI scope

| ID | Case | Expected |
|---|---|---|
| FT-01 | Complete a payment with Stripe test cards via hosted Checkout | Card fields only on Stripe's domain; no request from the browser to our origin contains card data (network capture) |
| FT-02 | POST any of our endpoints with a body containing a Luhn-valid card number | 400; security log without the value; nothing stored |
| FT-03 | CSP and script inventory on pricing/checkout-start pages | Only allowlisted scripts; no third-party analytics/tag managers; violation reports go to our endpoint |
| FT-04 | Inspect DB schema and data, Stripe metadata we send | No PAN/CVC/track columns or values; metadata holds internal IDs only |

### Webhooks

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

### Subscription state

| ID | Case | Expected |
|---|---|---|
| FT-13 | Open `/billing/success?session_id=…` without payment, with another account's session, or replayed | No access granted; page shows "processing" then the true state |
| FT-14 | Tamper with plan/price in the checkout request | Server uses DB price; tampered values rejected (unknown keys → 400) |
| FT-15 | Failed payment (Stripe decline test card / test clock renewal failure) | `GRACE` with banner and email; `SUSPENDED` after grace; recovery on `invoice.paid` |
| FT-16 | Cancel at period end; immediate cancel by Finance; reactivate | States per F05; audit events; no access after end |

### Permissions

| ID | Case | Expected |
|---|---|---|
| FT-17 | CU-A requests CU-B's subscription, invoices, payment display, refund (API + pages) | 404 / Not Found; `access_denied` audited |
| FT-18 | SUP-1 requests finance-only data (invoice amounts history, billing address, reconciliation, invoice download) | 403/404; Support DTO key set excludes these fields |
| FT-19 | SUP-1 or CU-A tries to execute a refund; ADM-1 tries to execute a refund | 403 |
| FT-20 | FIN-1 requests and approves own refund above threshold; without step-up; amount > captured | 403 / 403 STEP_UP_REQUIRED / 400; FIN-2 approval works; idempotent on retry |
| FT-21 | Staff login without MFA reaching any staff endpoint | Blocked until MFA completed |
| FT-22 | User removed or demoted while logged in | Next request denied; session invalid |
| FT-23 | Unauthenticated / wrong-role calls to every staff and admin endpoint | 401 / 403 / 404 as specified; error bodies generic |

### Audit

| ID | Case | Expected |
|---|---|---|
| FT-24 | Every action in F08 §2 performed in the suite | Exactly the expected audit rows (actor, action, resource, time, result) with allowlisted metadata only |
| FT-25 | Tamper with an audit row (superuser in test DB) | `audit:verify` reports it; `sf_app` cannot UPDATE/DELETE |

### Data exposure

| ID | Case | Expected |
|---|---|---|
| FT-26 | Run all flows with canaries; scan app logs, error responses, browser console, emails (mock), audit metadata | No card-like values, no NPI canaries |
| FT-27 | Inspect API responses and RSC payloads per role (incl. admin screens) | Only the role's DTO fields; UI never renders more than the DTO |
| FT-28 | Repo scan: fixtures, snapshots, screenshots, docs | No real card numbers or secrets; only documented Stripe test numbers in Stripe-only contexts |

### Secrets & environments

| ID | Case | Expected |
|---|---|---|
| FT-29 | Start non-production with `sk_live_`/`rk_live_`; production with test key; missing webhook secret | Boot refused; error names the variable, not the value |
| FT-30 | CI: commit a fake `sk_live_…` / `whsec_…` on a throwaway branch | gitleaks fails the build |


---

# Part F — Plan & Decisions

## Week 3 Plan — FinTech Engineering: PCI DSS, GLBA & SOC 2 Readiness

### Objective

Build a SaaS subscription module where customers pay through Stripe and receive access only from verified server state, staff see only what their role needs, every financial action is auditable, and the team can show evidence that controls operate.

**Habits we practise:** Data → Access → Boundaries → Transactions → Auditability → Evidence.

### Topics → docs

| Topic | Doc |
|---|---|
| PCI DSS terms, scope, SAQ/ROC/AOC | F00, F03 |
| Tokenization, never-store list | F02 |
| Stripe architecture, never trust the redirect | F03, F05 |
| Webhook security & reliability | F06 |
| GLBA / NPI | F00 §4, F11 |
| Access control (Customer, Support, Finance, Admin) | F07 |
| SOC 2 controls + evidence | F12 |
| Production access, secrets, environments | F09 |
| Auditability | F08 |
| KYC/AML awareness | F10 |

### Workstreams

| Workstream | Scope |
|---|---|
| Discovery & boundaries | Vocabulary, discovery questions, decision log, responsibility split |
| Architecture review | PCI-scope minimisation, provider boundaries, tokenization, webhooks, secrets, auditability, production access, environments, vendors, backup/recovery, SOC 2 control/evidence mapping |
| Server | Stripe test integration, checkout sessions, webhook inbox/processor, subscription states, roles, refunds, audit, evidence exports, KYC mock |
| UI | Pricing → hosted Checkout, billing page, failed-payment states, support/finance/admin consoles, dangerous-action UX, masking, non-leaky errors |
| QA | Payment, permission and data-exposure misuse tests; evidence collection |

### Day by day

| Day | Discovery | Architecture | Server | UI | QA |
|---|---|---|---|---|---|
| Mon | Vocabulary, discovery questions | Repo baseline, boundary map, data inventory, ADR-001..003 | Bootstrap, config/secrets, data model, roles | Shell, pricing, CSP | Test plan, fixtures |
| Tue | Responsibility split | Webhook design review | Checkout session, webhook endpoint + inbox, processor | Success/cancel pages, billing page | Webhook & payment tests |
| Wed | SOC 2 vocabulary | Mid-week PCI-scope & webhook audit | Subscription lifecycle, failed payments, customer APIs, support/finance APIs | Support & finance consoles | Permission tests |
| Thu | Decision log update | Control → evidence mapping | Refunds, audit & evidence exports, recovery tools, KYC mock | Admin console, webhook history, dangerous-action UX | Data-exposure sweep, evidence pack |
| Fri | Demo framing | Final audit + sign-off | FT suite + CI | Hardening, e2e, demo | Live misuse demo |

### Friday review — questions to answer

1. **PCI:** Where could cardholder data enter? Why don't we need to store raw card data? What reduces our PCI exposure?
2. **Payment architecture:** How does Stripe tell our backend about success/failure? Why not trust the success page?
3. **Webhooks:** How do we verify a Stripe webhook? What happens if Stripe sends the same event twice?
4. **Financial data:** What sensitive customer information do we store? Who can access it?
5. **GLBA:** Which nonpublic financial/customer information could need additional safeguards?
6. **SOC 2:** Three Control → Evidence examples.
7. **Vendors:** What does Stripe process, what stays in FinTech Secure SaaS, where is the responsibility boundary?
8. **Auditability:** Can we show who did what, when, and whether it succeeded — without exposing unnecessary data?

### Definition of Done

- [ ] FT-01..FT-30 automated and green; platform security tests still green.
- [ ] No card data anywhere (schema, logs, fixtures, metadata); CSP + script inventory documented.
- [ ] Webhooks verified, idempotent, order-tolerant, retry-safe, recoverable; webhook history visible.
- [ ] Role matrix implemented and tested; refunds with step-up + dual approval.
- [ ] Audit trail for every F08 action; chain verifies.
- [ ] Evidence register filled with at least one real artefact per control.
- [ ] Boundary map, data inventory, risk register, GLBA and SOC 2 mappings complete.

## ADR-001: Separate FinTech repository on the SecureFlow platform baseline

- Status: Accepted
- Date: Week 3, Monday

### Context

The original SecureFlow repository holds the secure-engineering baseline and a healthcare module with PHI. The FinTech module brings different data (payment references, financial NPI), a different provider boundary (Stripe), and a different evidence story (PCI scope, SOC 2).

### Decision

Create a separate repository that starts from the SecureFlow **platform** pieces (Next.js app structure, `withApi()`, policy, sessions/MFA/step-up, hash-chained audit, logging, config, field crypto, CI) and adds the FinTech domain. The healthcare module is not copied.

### Alternatives

| Option | Pros | Cons |
|---|---|---|
| Add FinTech as a module in the same repo | One codebase | Mixes PHI and financial contexts; muddies PCI-scope explanation; harder to show to FinTech clients |
| Start from scratch | Clean | Re-solves platform problems; loses proven patterns |

### Security consequences

- Clear, small scope statement: "this codebase never contains PHI and never contains cardholder data".
- Platform fixes must be ported deliberately between repos (track in both changelogs).

## ADR-002: Stripe-hosted Checkout + Customer Portal to keep card data out

- Status: Accepted
- Date: Week 3, Monday

### Context

Any system that stores, processes or transmits cardholder data — or can affect its security — is in PCI scope. The more of our app that touches card data, the larger the scope and the evidence burden for the client.

### Decision

- Customers enter card details only on **Stripe Checkout** (hosted page). Card changes use the **Stripe Customer Portal**.
- Our server creates Checkout/Portal sessions; stores only IDs, statuses, amounts and display metadata (brand/last4/expiry month-year from Stripe's API).
- Pages that start checkout have a strict CSP and a maintained script inventory (supports the SAQ A script eligibility criterion).
- A card-pattern guard rejects card-like values in any request body; CI scans the repo for card numbers and Stripe secrets.

### Alternatives

| Option | Pros | Cons |
|---|---|---|
| Stripe Elements (card fields in a Stripe iframe on our page) | More custom UX | Our page hosts the iframe → stronger script controls needed; still SAQ A-oriented but more responsibility |
| Custom card form + API | Full control | Card data passes through our systems → SAQ D-level scope; unacceptable for this product |

### Security consequences

- Our CDE footprint is minimal; remaining responsibilities: checkout-starting pages, credentials, webhook endpoint (FT-01..FT-04).
- The client and its QSA decide the validation type; we provide architecture and evidence.

## ADR-003: Webhook inbox, idempotent worker, outbox and recovery

- Status: Accepted
- Date: Week 3, Tuesday

### Context

Stripe webhooks are delivered at least once, may arrive out of order, are retried for a limited time, and can occasionally produce separate events for the same change. A naive handler can double-activate accounts, send duplicate emails or lose events during outages.

### Decision

- Endpoint: verify signature on the raw body → insert into `webhook_events` (unique `stripe_event_id`) → return 2xx.
- Worker: claim with `FOR UPDATE SKIP LOCKED`, fetch the current object from Stripe, apply idempotent transitions and audit in one transaction, emit side effects via an outbox keyed `(event_id, effect)`.
- Retries with backoff → dead-letter; admin replay and recovery from Stripe's events list (audited, step-up).
- Daily reconciliation compares entitlements with Stripe subscriptions.

### Alternatives

| Option | Pros | Cons |
|---|---|---|
| Synchronous processing in the request | Simple | Timeouts, retries, duplicate effects |
| Redis-only dedupe | Fast | Volatile; weaker evidence trail |
| External event gateway | Managed dedupe/replay | New vendor in the data path; vendor review needed |

### Security consequences

- Forged events rejected (FT-05); duplicates and reordering harmless (FT-06..FT-08); failures recoverable (FT-09..FT-11).
- The inbox doubles as evidence for "payment events are processed exactly once" (C-07).

## ADR-004: Customer/Support/Finance/Admin roles and refund separation of duties

- Status: Accepted
- Date: Week 3, Monday

### Context

Support needs to help customers without seeing all financial information. Finance needs payment records and refunds. Admins manage access but should not routinely see financial details. Refunds move money and are a fraud target.

### Decision

- Four roles with dedicated DTOs (matrix in F07).
- Support can request refunds; only Finance executes them, with step-up MFA, reason code, amount limits and **dual approval** above a threshold (requester ≠ approver).
- Admin cannot execute refunds; Finance cannot change roles.
- Developers have no production financial-data access by default.

### Alternatives

| Option | Pros | Cons |
|---|---|---|
| Single "staff" role | Simple | Over-exposure, no separation of duties |
| Refunds by Support | Faster for customers | Fraud and error risk; weak control evidence |

### Security consequences

- FT-17..FT-23 cover isolation and role boundaries; refund controls produce clear evidence (C-09).
- Thresholds and policies are client decisions (D-02).

## ADR-005: Evidence collection built into the product

- Status: Accepted
- Date: Week 3, Thursday

### Context

Clients preparing for SOC 2 (especially Type II) need evidence that controls operate over time. Evidence assembled by hand before an audit is slow and unreliable.

### Decision

- Keep a control → evidence register (F12, evidence/register.md).
- Provide scripts that export evidence on a schedule: role matrix, users/roles/MFA, webhook metrics, audit-chain verification, reconciliation results, CI security runs.
- Exports contain no card data and minimal NPI; they are stored outside the repo (git-ignored) in the client's evidence store.

### Alternatives

| Option | Pros | Cons |
|---|---|---|
| Manual screenshots | No code | Inconsistent, easy to forget, hard to prove timing |
| Compliance platform only | Automated collection | Platform choice is the client's; our exports feed it either way |

### Security consequences

- Evidence exports become sensitive artefacts themselves → access-controlled, audited (`access_review_exported`, `reconciliation_exported`).


---

# Part G — Checklists

## Checklist — Adding a Payment / Financial Data Field

- [ ] **Is it card data?** PAN, CVC, PIN, track data → **stop. Not allowed.**
- [ ] **Purpose:** which workflow needs it? Can we use a Stripe reference or retrieve it on demand instead of storing it?
- [ ] **Class** recorded in F02: Payment-Reference / Financial-NPI / Identity-NPI / Operational
- [ ] **Role visibility** decided for Customer, Support, Finance, Admin (F07) and DTO tests updated
- [ ] **Storage:** plain, field-encrypted, or not stored
- [ ] **Logs:** never logged; redaction path added if it could appear in an object
- [ ] **Audit:** viewing/changing it by staff is audited (no value in metadata)
- [ ] **Stripe metadata:** not copied there (metadata = internal IDs only)
- [ ] **Exports:** included only if needed; reconciliation export schema updated and reviewed
- [ ] **Retention:** covered by the retention policy
- [ ] **Tests:** FT data-exposure tests cover it

## Checklist — Webhook Handler Change

- [ ] Event type added to the endpoint's subscription list **only if handled** (and removed when no longer handled)
- [ ] Signature verification still happens on the raw body before anything else
- [ ] Inbox insert before 2xx; unique `stripe_event_id`
- [ ] Handler is idempotent: running it twice gives the same state and no extra effects
- [ ] Order-tolerant: fetches current object / compares `updated` timestamps
- [ ] Side effects (email, credits, orders) go through the outbox `(event_id, effect)`
- [ ] Failure path: throws → RETRY with backoff → DEAD with sanitised error
- [ ] Audit event for the state change (in the same transaction)
- [ ] No payload or object fields in logs
- [ ] Tests: valid, invalid signature, duplicate, concurrent duplicate, out-of-order, DB failure, replay
- [ ] Local check with `stripe trigger <event>`

## Checklist — Vendor Review

### Technical (engineering)
- [ ] Exact data sent and received (field list); can we send less?
- [ ] Does it receive card data, financial NPI or identity data?
- [ ] Integration point is a single server-side module; credentials restricted to needed permissions
- [ ] Webhooks signed and verified; inbox/idempotency pattern applied
- [ ] Scripts it adds to our pages (CSP and script-inventory impact; never on billing pages without review)
- [ ] Data region, retention, deletion, training use, subprocessors
- [ ] Kill switch and behaviour when disabled
- [ ] Row added to F04

### Contract & compliance (client)
- [ ] Security reports on file (e.g. PCI AOC, SOC 2 report) — requested by the client
- [ ] Contract terms: confidentiality, incident notice, data return/deletion
- [ ] Decision recorded in the decision log (F01)

## Checklist — Production Access Request

- [ ] Ticket ID and specific reason (why app screens are not enough)
- [ ] Systems: DB / live Stripe dashboard / logs / backups
- [ ] Duration (≤ 2 hours) and least-privilege role (e.g. Stripe view-only)
- [ ] Approved by (role per contract) at (time)
- [ ] Short-lived credentials; MFA; no shared accounts
- [ ] Session/query logging enabled
- [ ] Access expired and credentials revoked
- [ ] Summary of what was accessed attached to the ticket within 1 working day
- [ ] Recorded in the evidence register (C-01/C-02)

## Checklist — Evidence Collection

### Monthly
- [ ] `npm run evidence:collect` — role matrix, users/roles/MFA, webhook metrics, audit verify, reconciliation summary, CI security runs
- [ ] Upload exports to the client's evidence store; record in evidence/register.md
- [ ] Review webhook DEAD events and reconciliation mismatches; record outcomes

### Quarterly
- [ ] Access review (app users, Stripe team, cloud IAM, DB roles) — reviewer signs off; removals done
- [ ] Restore test into isolated environment; verification queries; record result
- [ ] Rotate webhook signing secret and restricted API keys (or record why not)
- [ ] Review script inventory and CSP for billing pages
- [ ] Review vendor list

### Per release
- [ ] PRs approved, CI green (security suite included), deployment record kept

## Checklist — PR Security Review

### Platform
- [ ] Every route uses `withApi()`; is listed in F14; has policy, schema, audit decision and a test
- [ ] Owner/actor/role from the session; scoped queries; 404 for invisible resources
- [ ] Role DTOs only; nothing extra rendered or passed to Client Components
- [ ] No secrets in code; new env vars in `env.ts` and `.env.example` (placeholders)
- [ ] No PII/NPI or bodies in logs

### Payments / FinTech (P1–P15)
- [ ] No card data anywhere (P1)
- [ ] Stripe only via the server client module; secret never client-side (P2)
- [ ] Checkout created server-side with DB price, own customer, idempotency key (P3)
- [ ] Access only from verified server state (P4)
- [ ] Webhooks: raw-body signature, inbox, idempotent, order-tolerant, retry-safe (P5–P8)
- [ ] Idempotency keys on Stripe writes (P9)
- [ ] Role views match F07; refunds controlled (P10, P11)
- [ ] Audit without sensitive metadata (P12)
- [ ] Environment checks intact (P13); scripts/CSP reviewed (P14)
- [ ] FT test IDs covered (P15): ______


---

# Part H — Repository Files

## `CLAUDE.md`

````markdown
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
````

## `.env.example`

````bash
# FinTech Secure SaaS — example configuration (LOCAL DEVELOPMENT ONLY)
# Copy to .env and replace values. Never commit .env.
# The app refuses to start if a LIVE Stripe key is present outside production,
# or if any secret is missing or still equal to the placeholder below.

NODE_ENV=development
PORT=3000
APP_ORIGIN=http://localhost:3000
LOG_LEVEL=info

DATABASE_URL=postgresql://sf_app:change-me-app@localhost:5432/fintech_secure_saas
DATABASE_MIGRATOR_URL=postgresql://sf_migrator:change-me-migrator@localhost:5432/fintech_secure_saas

# Field encryption keyring (JSON: version -> base64 32-byte key)
FIELD_ENCRYPTION_KEYRING={"v1":"REPLACE_WITH_32_BYTE_BASE64_KEY"}
FIELD_ENCRYPTION_KEY_VERSION=v1
AUDIT_SEARCH_HMAC_KEY=REPLACE_WITH_32_BYTE_BASE64_KEY

# Stripe — TEST MODE ONLY in this repository.
# Server key: use a RESTRICTED key (rk_test_) with only the permissions in docs/fintech/09.
STRIPE_SECRET_KEY=rk_test_REPLACE_ME
STRIPE_WEBHOOK_SECRET=whsec_REPLACE_ME
STRIPE_MODE=test                     # must be "test" unless NODE_ENV=production
# The publishable key is NOT needed when using Stripe-hosted Checkout redirect.

# Billing behaviour
BILLING_GRACE_PERIOD_DAYS=7
REFUND_DUAL_APPROVAL_THRESHOLD_CENTS=20000

# Session / MFA
STAFF_IDLE_TIMEOUT_MIN=15
CUSTOMER_IDLE_TIMEOUT_MIN=30
MFA_ISSUER=FinTech Secure SaaS (local)
COOKIE_SECURE=false

# KYC provider (mock in this repo; real providers need a vendor review)
KYC_ADAPTER=mock
KYC_WEBHOOK_SECRET=REPLACE_ME
````

## `.github/pull_request_template.md`

````markdown
## What does this PR do?

<!-- One or two sentences. Link the issue / phase. -->

## Security checklist

- [ ] Route listed in docs/fintech/14 with policy, schema, audit decision and a test
- [ ] No card data anywhere: fields, logs, fixtures, snapshots, Stripe metadata (P1)
- [ ] Stripe calls only via the server client; idempotency keys on writes (P2, P9)
- [ ] Access granted only from verified server state, never from the redirect (P4)
- [ ] Webhook changes: raw-body signature, inbox, idempotent, order-tolerant, retry-safe (P5–P8)
- [ ] Role DTOs match docs/fintech/07; nothing extra rendered (P10)
- [ ] Financial/admin actions audited without sensitive metadata (P12)
- [ ] No secrets in code; env vars validated; live/test separation intact (P13)
- [ ] New scripts on billing/staff pages? CSP + script inventory updated (P14)
- [ ] FT test IDs covered: ______

## Evidence produced
<!-- e.g. new test names, updated evidence exporter, screenshots (synthetic data) -->

## How was this tested?
````

## `.github/CODEOWNERS`

````text
# Security-sensitive areas require architecture review.
# Replace the team handles with your GitHub organization teams or usernames.

/src/server/payments/        @your-org/architecture-reviewers
/src/server/webhooks/        @your-org/architecture-reviewers
/src/server/billing/         @your-org/architecture-reviewers
/src/server/policy/          @your-org/architecture-reviewers
/src/server/auth/            @your-org/architecture-reviewers
/src/server/audit/           @your-org/architecture-reviewers
/src/server/config/          @your-org/architecture-reviewers
/src/server/evidence/        @your-org/architecture-reviewers
/src/middleware.ts           @your-org/architecture-reviewers
/prisma/                     @your-org/architecture-reviewers
/.github/workflows/          @your-org/architecture-reviewers
/tests/security/             @your-org/qa
/docs/                       @your-org/architecture-reviewers
````
