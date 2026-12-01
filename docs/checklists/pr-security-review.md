# Checklist — PR Security Review

## Platform
- [ ] Every route uses `withApi()`; is listed in [F14](../fintech/14-api-data-model.md); has policy, schema, audit decision and a test
- [ ] Owner/actor/role from the session; scoped queries; 404 for invisible resources
- [ ] Role DTOs only; nothing extra rendered or passed to Client Components
- [ ] No secrets in code; new env vars in `env.ts` and `.env.example` (placeholders)
- [ ] No PII/NPI or bodies in logs

## Payments / FinTech (P1–P15)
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
