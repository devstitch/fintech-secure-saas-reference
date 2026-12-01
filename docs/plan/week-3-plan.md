# Week 3 Plan — FinTech Engineering: PCI DSS, GLBA & SOC 2 Readiness

## Objective

Build a SaaS subscription module where customers pay through Stripe and receive access only from verified server state, staff see only what their role needs, every financial action is auditable, and the team can show evidence that controls operate.

**Habits we practise:** Data → Access → Boundaries → Transactions → Auditability → Evidence.

## Topics → docs

| Topic | Doc |
|---|---|
| PCI DSS terms, scope, SAQ/ROC/AOC | [F00](../fintech/00-fintech-context.md), [F03](../fintech/03-payment-architecture-pci-scope.md) |
| Tokenization, never-store list | [F02](../fintech/02-data-inventory-classification.md) |
| Stripe architecture, never trust the redirect | [F03](../fintech/03-payment-architecture-pci-scope.md), [F05](../fintech/05-subscription-lifecycle.md) |
| Webhook security & reliability | [F06](../fintech/06-webhook-architecture.md) |
| GLBA / NPI | [F00 §4](../fintech/00-fintech-context.md), [F11](../fintech/11-glba-safeguards-mapping.md) |
| Access control (Customer, Support, Finance, Admin) | [F07](../fintech/07-access-control.md) |
| SOC 2 controls + evidence | [F12](../fintech/12-soc2-controls-evidence.md) |
| Production access, secrets, environments | [F09](../fintech/09-secrets-environments-production-access.md) |
| Auditability | [F08](../fintech/08-auditability.md) |
| KYC/AML awareness | [F10](../fintech/10-kyc-aml-awareness.md) |

## Workstreams

| Workstream | Scope |
|---|---|
| Discovery & boundaries | Vocabulary, discovery questions, decision log, responsibility split |
| Architecture review | PCI-scope minimisation, provider boundaries, tokenization, webhooks, secrets, auditability, production access, environments, vendors, backup/recovery, SOC 2 control/evidence mapping |
| Server | Stripe test integration, checkout sessions, webhook inbox/processor, subscription states, roles, refunds, audit, evidence exports, KYC mock |
| UI | Pricing → hosted Checkout, billing page, failed-payment states, support/finance/admin consoles, dangerous-action UX, masking, non-leaky errors |
| QA | Payment, permission and data-exposure misuse tests; evidence collection |

## Day by day

| Day | Discovery | Architecture | Server | UI | QA |
|---|---|---|---|---|---|
| Mon | Vocabulary, discovery questions | Repo baseline, boundary map, data inventory, ADR-001..003 | Bootstrap, config/secrets, data model, roles | Shell, pricing, CSP | Test plan, fixtures |
| Tue | Responsibility split | Webhook design review | Checkout session, webhook endpoint + inbox, processor | Success/cancel pages, billing page | Webhook & payment tests |
| Wed | SOC 2 vocabulary | Mid-week PCI-scope & webhook audit | Subscription lifecycle, failed payments, customer APIs, support/finance APIs | Support & finance consoles | Permission tests |
| Thu | Decision log update | Control → evidence mapping | Refunds, audit & evidence exports, recovery tools, KYC mock | Admin console, webhook history, dangerous-action UX | Data-exposure sweep, evidence pack |
| Fri | Demo framing | Final audit + sign-off | FT suite + CI | Hardening, e2e, demo | Live misuse demo |

## Friday review — questions to answer

1. **PCI:** Where could cardholder data enter? Why don't we need to store raw card data? What reduces our PCI exposure?
2. **Payment architecture:** How does Stripe tell our backend about success/failure? Why not trust the success page?
3. **Webhooks:** How do we verify a Stripe webhook? What happens if Stripe sends the same event twice?
4. **Financial data:** What sensitive customer information do we store? Who can access it?
5. **GLBA:** Which nonpublic financial/customer information could need additional safeguards?
6. **SOC 2:** Three Control → Evidence examples.
7. **Vendors:** What does Stripe process, what stays in FinTech Secure SaaS, where is the responsibility boundary?
8. **Auditability:** Can we show who did what, when, and whether it succeeded — without exposing unnecessary data?

## Definition of Done

- [ ] FT-01..FT-30 automated and green; platform security tests still green.
- [ ] No card data anywhere (schema, logs, fixtures, metadata); CSP + script inventory documented.
- [ ] Webhooks verified, idempotent, order-tolerant, retry-safe, recoverable; webhook history visible.
- [ ] Role matrix implemented and tested; refunds with step-up + dual approval.
- [ ] Audit trail for every F08 action; chain verifies.
- [ ] Evidence register filled with at least one real artefact per control.
- [ ] Boundary map, data inventory, risk register, GLBA and SOC 2 mappings complete.
