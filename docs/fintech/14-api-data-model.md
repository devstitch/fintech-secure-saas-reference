# F14 — API Contract & Data Model

All endpoints use the platform `withApi()` pipeline, error contract, strict schemas and role DTOs. **An endpoint exists only if it is listed here.** Staff reads of a customer's financial details write an audit event before data is returned.

## 1. Endpoints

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
| `POST /csp-report` | CSP violation reports (03 §7). Outside `/api` and `withApi` (browser reports carry no session or JSON content type); per-IP rate limit, 8 KB cap, body discarded, only directive + blocked origin logged; always 204 | Public (browser) | — |

## 2. Schemas (all `.strict()`)

```ts
CheckoutSessionReq = { planId: uuid }                       // price resolved server-side
CustomerSearch     = { email?: email, accountId?: uuid }    // exactly one
RefundRequest      = { invoiceId: uuid, amountCents: int > 0, reasonCode: enum(duplicate,fraudulent,requested_by_customer,service_issue), note?: str(..300) }
CancelReq          = { reasonCode: enum(...), note?: str(..300) }
EntitlementOverride= { state: enum(ACTIVE,SUSPENDED), reason: str(20..300), expiresAt: datetime (≤ 30 days) }
WebhookReplay      = { reason: str(10..300) }
// A card-pattern guard runs on every JSON body: any Luhn-valid 13–19 digit sequence → 400 + security log (no value)
```

## 3. Data model (Prisma sketch)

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

**As implemented in FJ3** (`prisma/schema.prisma` is authoritative; this sketch is kept for reading):

- A "payment" is an `Invoice` row (FJ0 decision A2). `RefundRequest` references `invoiceId`; its idempotency key is `refund:<invoiceId>:<refundRequestId>`.
- `Dispute` (A5): `id`, `accountId`, `invoiceId?`, `stripeDisputeId @unique`, `stripeChargeId`, `amountCents`, `currency`, `status`, `reason`, `createdAt`, `updatedAt`. Filled by `charge.dispute.created`; read by `GET /api/finance/disputes`.
- Status columns are enums, not free strings: `RefundRequestStatus` (PENDING_APPROVAL, APPROVED, REJECTED, SUBMITTED, SUCCEEDED, FAILED; A6), `WebhookEventStatus` (RECEIVED, PROCESSING, PROCESSED, RETRY, DEAD, IGNORED; F06 §3), `OutboxEffectStatus` (PENDING, DONE, FAILED), `KycStatus` (F10 §1).
- `RefundAlert` (FJ12): `approverId`, `day` (UTC date), `kind` (`count` or `amount`), `count`, `totalCents`, unique per (approver, day, kind). A row is written when one approver approves more than `REFUND_ALERT_MAX_COUNT_PER_DAY` refunds (default 5) or more than `REFUND_ALERT_MAX_CENTS_PER_DAY` (default 100000) in a day. The thresholds are client policy, configurable. `sf_app` may only SELECT and INSERT.
- `ReconciliationMismatch` (FJ13): `runAt`, `accountId`, `stripeSubscriptionId`, `expected` (the entitlement implied by Stripe now), `actual` (ours). Written by the daily reconciliation job (`npm run job:reconcile`, also run by the in-process poller) for Finance. It is never auto-fixed. `sf_app` may only SELECT and INSERT.
- Webhook replay requires a written reason (10–300 characters) as a deliberate step. It is not stored: free text never enters the audit trail (A7). The `webhook_replayed` row records who replayed which event, and when.
- KYC (FJ14, mock provider):
  - `POST /api/webhooks/kyc` verifies `x-kyc-signature: t=<unix>,v1=<hex HMAC-SHA256(KYC_WEBHOOK_SECRET, "<t>.<rawBody>")>` with a 5-minute tolerance and a timing-safe compare. It then records `kyc:<event id>` in the same inbox (unique) and returns 200.
  - The worker re-fetches the result from the provider.
  - Customers see only `not_started`, `pending` (which also covers manual review), `verified` or `needs_more_information`. They never see reason codes.
  - Manual review decisions need ADMIN and a reason code; the note is stored only on the KYC check.
- Refund approval re-checks the refundable amount under row locks. An approved request whose Stripe call failed resumes with the same idempotency key, so retrying never refunds twice.
- `Plan.stripePriceId` is nullable until `npm run stripe:sync-plans` sets it. Checkout refuses a plan without one.
- Database constraints: `PaymentMethodDisplay.last4` must be exactly four digits; expiry month and year are range-checked; amounts are non-negative integer cents; currency is a lower-case ISO code; plan interval is `month` or `year`.
- `sf_app` privileges: SELECT/INSERT/UPDATE on domain tables, **no DELETE or TRUNCATE** on accounts, plans, subscriptions, invoices, refund requests, disputes, webhook events, outbox effects or KYC checks. DELETE is allowed only on `PaymentMethodDisplay`, a display cache replaced when the card changes. `AuditEvent` is SELECT/INSERT only, plus an append-only trigger.
- The schema guard (`npm run check:schema`, CI) reads `information_schema`. It fails on card-like column names, payload-like names, and JSON columns outside the reviewed allowlist (`Account.billingAddress`, `AuditEvent.metadata`).

## 4. Seed (synthetic)

Customers `CU-A` (active), `CU-B` (past_due), `CU-C` (cancelled) with `@example.test` emails; `SUP-1`; `FIN-1`, `FIN-2` (for dual approval); `ADM-1`; plans `starter` (19.00 USD/month), `pro` (49.00 USD/month). `npm run db:seed` writes our database only and refuses in production. It needs `SEED_PASSWORD` and never prints it. Stripe Products/Prices are created in **test mode** by `npm run stripe:sync-plans`, which is idempotent by `lookup_key`. Personas get Stripe customers and subscriptions through the real checkout flow (FJ6+), so no invented `cus_`/`sub_` ids are stored.
