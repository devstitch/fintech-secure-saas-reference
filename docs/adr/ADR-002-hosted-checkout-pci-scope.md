# ADR-002: Stripe-hosted Checkout + Customer Portal to keep card data out

- Status: Accepted
- Date: Week 3, Monday

## Context

Any system that stores, processes or transmits cardholder data — or can affect its security — is in PCI scope. The more of our app that touches card data, the larger the scope and the evidence burden for the client.

## Decision

- Customers enter card details only on **Stripe Checkout** (hosted page). Card changes use the **Stripe Customer Portal**.
- Our server creates Checkout/Portal sessions; stores only IDs, statuses, amounts and display metadata (brand/last4/expiry month-year from Stripe's API).
- Pages that start checkout have a strict CSP and a maintained script inventory (supports the SAQ A script eligibility criterion).
- A card-pattern guard rejects card-like values in any request body; CI scans the repo for card numbers and Stripe secrets.

## Alternatives

| Option | Pros | Cons |
|---|---|---|
| Stripe Elements (card fields in a Stripe iframe on our page) | More custom UX | Our page hosts the iframe → stronger script controls needed; still SAQ A-oriented but more responsibility |
| Custom card form + API | Full control | Card data passes through our systems → SAQ D-level scope; unacceptable for this product |

## Security consequences

- Our CDE footprint is minimal; remaining responsibilities: checkout-starting pages, credentials, webhook endpoint (FT-01..FT-04).
- The client and its QSA decide the validation type; we provide architecture and evidence.
