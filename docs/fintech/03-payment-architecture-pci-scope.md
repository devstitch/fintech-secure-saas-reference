# F03 — Payment Architecture & PCI-Scope Minimisation

## 1. The principle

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

## 2. Where cardholder data could enter — and how we close each door

| Entry point | Risk | Control |
|---|---|---|
| Our pricing/checkout pages | Malicious or compromised script alters the redirect or injects a fake card form (e-skimming) | Strict CSP with Stripe domains only; script inventory with justification; Subresource Integrity for any static third-party script; no third-party analytics/tag managers on billing pages; change detection on page headers/scripts in CI |
| Our API | Client posts card fields to us | Schemas are strict allowlists; a card-pattern guard rejects PAN-like strings anywhere in request bodies (logged as security event without the value) |
| Support channel | Customer pastes a card number into a support ticket or chat | Support UI never has a "card" field; ticket integrations scrub PAN patterns; training note |
| Logs / errors | Stripe objects or request bodies dumped | Never log bodies or Stripe objects; redaction of card-like patterns as a safety net |
| Webhook payloads | Payment objects contain billing details | Verify, then store only a minimal projection; never log the payload |
| Test data | Real cards used "just to try" | Only Stripe test cards, only typed into Stripe Checkout in test mode; CI blocks Luhn-valid PANs in repo |
| Imports/exports | CSV with card data | No card fields in any import/export schema |

## 3. Why our scope stays small (supports SAQ A eligibility)

- Card entry happens on **Stripe Checkout**, served from Stripe's domain; card data goes **directly** from the customer's browser to Stripe.
- Our servers create sessions with **IDs and prices**, receive **tokens/IDs and statuses**, and never receive PAN/CVV.
- Our database contains **no CHD/SAD**; at most brand/last4/expiry month-year for display, retrieved from Stripe.
- Our remaining responsibility: the security of the pages that send customers to Checkout (SAQ A eligibility criterion on scripts), our Stripe credentials, and our webhook endpoint.

The client and its acquirer/QSA decide the validation type; this architecture is designed so SAQ A is defensible.

## 4. Never trust the redirect

The success URL (`/billing/success?session_id=cs_…`) only means "the customer came back". It is **not** proof of payment.

- The success page shows *"Payment received — activating your plan…"* and polls `GET /api/billing/subscription`.
- Access is granted **only** when the backend has processed a **verified webhook** (e.g. `checkout.session.completed` + `invoice.paid` / `customer.subscription.updated` with active status) **or** has retrieved the Checkout Session / Subscription from Stripe with a server-side API call and confirmed status.
- A forged success URL, a replayed session ID, or a session belonging to another customer never grants access (FT-13).

## 5. Checkout Session creation rules

| Rule | Why |
|---|---|
| Price comes from **our DB plan → Stripe Price ID**, never from the client | Prevent price tampering |
| Customer is the **logged-in user's** Stripe Customer (create once, store `cus_`) | Prevent account mix-ups |
| `client_reference_id` = our internal account ID; `metadata` = internal IDs only | Correlate webhooks without PII in metadata |
| Idempotency key on session creation (`checkout:<accountId>:<planId>:<nonce>`) | Double clicks don't create duplicate sessions |
| One active subscription per account (server check) | Prevent duplicate subscriptions |
| `success_url` / `cancel_url` built server-side from `APP_ORIGIN` | No open redirect |

## 6. Customer Portal for card changes

Card updates, payment-method changes and invoice downloads use the **Stripe Customer Portal** (server-created portal session for the logged-in customer). We never build card-update forms.

## 7. CSP for billing pages

Allow only what Stripe's integration security guide lists for Checkout redirect (e.g. `checkout.stripe.com` where needed) and our own origin; `frame-ancestors 'none'`; no `unsafe-inline` scripts; report-only endpoint to detect violations. Keep the CSP and the script inventory in `docs/fintech/script-inventory.md` (created in implementation) as SAQ A eligibility evidence.
