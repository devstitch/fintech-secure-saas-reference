# F04 — Vendor Boundary Map

## 1. FinTech Secure SaaS ↔ Stripe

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

## 2. The four questions

| Question | Answer |
|---|---|
| **What data goes to Stripe?** | From us: customer email and name (for receipts/invoices), internal account ID in `metadata`, plan Price ID, refund requests (charge/payment ID, amount, reason). From the customer directly: card details (PAN, expiry, CVC), billing address if collected by Checkout |
| **What returns to FinTech Secure SaaS?** | Object IDs (`cs_`, `cus_`, `sub_`, `in_`, `pi_`, `ch_`, `re_`, `evt_`), statuses, amounts, currency, period dates, failure codes, card brand/last4/expiry month-year, hosted invoice URLs |
| **What does FinTech Secure SaaS store?** | IDs, statuses, amounts, plan/entitlement state, minimal display card metadata, webhook event history (ID, type, object ID, timestamps, processing status), refunds with approvers, audit events |
| **What does FinTech Secure SaaS deliberately avoid storing?** | PAN, CVC, PIN, track data, full payment credentials, full webhook payloads, full Stripe API responses, card data in Stripe metadata |

## 3. Responsibility boundary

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

## 4. Other vendors in the data path

| Vendor | Data | Allowed? | Controls |
|---|---|---|---|
| Hosting / DB / backups | All app data (no CHD) | ✔ under contract | Encryption, IAM, region |
| Email provider | Receipts/notifications | ✔ minimal: no amounts beyond what the customer needs, never card data | Templates reviewed |
| KYC provider (mock here) | Identity data, documents | Only after vendor review | [F10](10-kyc-aml-awareness.md) |
| Logging / monitoring / error tracking | Redacted events | ✔ no NPI, no card patterns | Redaction tests |
| Analytics / tag managers / session replay | — | **✘ on billing and staff pages** | CSP blocks |
| Support/ticketing tools | Customer contact | Must not receive card data | PAN scrubbing |

Adding any vendor: [checklists/vendor-review.md](../checklists/vendor-review.md).
