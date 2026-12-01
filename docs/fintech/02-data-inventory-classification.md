# F02 — Financial Data Inventory & Classification

No field may be added without a row here ([checklists/payment-data-field.md](../checklists/payment-data-field.md)).

## 1. Classes

| Class | Definition | Handling |
|---|---|---|
| **PCI-Prohibited** | PAN, CVV/CVC, PIN, track data, full card credentials | **Never** enters our systems: not in requests, DB, logs, errors, analytics, tests, screenshots, tickets, chat |
| **Payment-Reference** | Provider IDs: `cus_`, `pm_`, `sub_`, `pi_`, `in_`, `ch_`, `re_`, `evt_`, `cs_` | Store; not secret, but internal — show to staff only where useful |
| **Financial-NPI** | Payment status, amounts, invoices, billing address, card brand/last4/expiry month-year, transaction history, refund history | Role-restricted; masked where possible; audited when viewed by staff; never logged |
| **Identity-NPI** | Legal name, DOB, address, ID document data, KYC results | Field-encrypted where high risk; role-restricted; audited; never logged |
| **Operational** | Plan, entitlement state, webhook processing status | Staff by role |
| **Secret** | Stripe keys, webhook secrets, KYC credentials, DB credentials, encryption keys | Secret manager only ([F09](09-secrets-environments-production-access.md)) |

## 2. Allowed to store vs never store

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

## 3. Field register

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
| `refundRequest.note` | Financial-NPI (free text) | Plain, max 300, card-pattern guarded | Finance, Support (own requests) | Never; never in audit metadata |
| `dispute.stripeDisputeId`, `stripeChargeId`, `amount`, `status`, `reason` | Payment-Reference / Financial-NPI | Plain | Finance | Never (amounts) |
| `webhookEvent.stripeEventId`, `type`, `objectId`, `status`, `attempts`, `lastError` (sanitised) | Operational | Plain | Admin, Finance (read) | IDs allowed |
| `kycCheck.providerRef`, `status`, `reasonCodes` | Identity-NPI | Plain | Self (status), Support (status), Admin/Compliance reviewer | Status only |
| `kycCheck.documentDataEnc` | Identity-NPI (high) | Not stored by default (provider holds it); if stored, field-encrypted | Compliance reviewer only | Never |
| `auditEvent.*` | Internal | Append-only, hash-chained | Admin, Finance (financial events) | N/A |

## 4. Minimum view per role (summary — full matrix in [F07](07-access-control.md))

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

## 5. Where financial data must never appear

URLs and query strings · page titles · browser storage · client bundles · application logs · error trackers · analytics/session replay · emails beyond what the customer needs · CI logs · test fixtures with real data · screenshots in the repo · tickets/chat · Stripe `metadata` fields (keep metadata to internal IDs only).
