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
