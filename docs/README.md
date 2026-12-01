# FinTech Secure SaaS — Documentation

> Engineering reference, not legal, compliance or audit advice. Stripe test mode and synthetic data only.

The question every doc helps answer:

> **What sensitive data exists, where does it move, who can access it, which vendor handles it, what do we store, and what evidence exists that the system is operating securely?**

## Start here

| Doc | What it answers |
|---|---|
| [00-baseline-and-scope.md](00-baseline-and-scope.md) | Why a separate repo; platform patterns carried over; what is new; project layout |
| [fintech/00-fintech-context.md](fintech/00-fintech-context.md) | PCI DSS, tokenization, GLBA/NPI, SOC 2, KYC/AML vocabulary; primary sources |
| [fintech/01-compliance-boundary-and-discovery.md](fintech/01-compliance-boundary-and-discovery.md) | Engineering vs compliance decisions; discovery questions; decision log |

## Data, architecture, boundaries

| Doc | What it answers |
|---|---|
| [fintech/02-data-inventory-classification.md](fintech/02-data-inventory-classification.md) | Allowed vs never-store; field register; minimum view per role |
| [fintech/03-payment-architecture-pci-scope.md](fintech/03-payment-architecture-pci-scope.md) | Hosted Checkout flow; where card data could enter; PCI scope; never trust the redirect |
| [fintech/04-vendor-boundary-map.md](fintech/04-vendor-boundary-map.md) | What goes to Stripe, what returns, what we store, what we avoid; responsibility split |
| [fintech/05-subscription-lifecycle.md](fintech/05-subscription-lifecycle.md) | Entitlement states, Stripe status mapping, failed payments, cancellation, refunds |
| [fintech/06-webhook-architecture.md](fintech/06-webhook-architecture.md) | Signature verification, inbox, idempotency, ordering, retries, dead-letter, recovery |

## Access, audit, operations

| Doc | What it answers |
|---|---|
| [fintech/07-access-control.md](fintech/07-access-control.md) | Customer, Support, Finance, Admin — exact access matrix |
| [fintech/08-auditability.md](fintech/08-auditability.md) | Audit event structure and catalogue |
| [fintech/09-secrets-environments-production-access.md](fintech/09-secrets-environments-production-access.md) | Secrets, environment separation, production access, backups |
| [fintech/10-kyc-aml-awareness.md](fintech/10-kyc-aml-awareness.md) | KYC workflow prototype and boundaries |

## Compliance mapping & evidence

| Doc | What it answers |
|---|---|
| [fintech/11-glba-safeguards-mapping.md](fintech/11-glba-safeguards-mapping.md) | Safeguards Rule elements → engineering support; incident escalation |
| [fintech/12-soc2-controls-evidence.md](fintech/12-soc2-controls-evidence.md) | Control → evidence register |
| [fintech/13-risk-register.md](fintech/13-risk-register.md) | Technical risks R-01..R-20 |

## Implementation contract & tests

| Doc | What it answers |
|---|---|
| [fintech/14-api-data-model.md](fintech/14-api-data-model.md) | Endpoints, schemas, data model, seed |
| [fintech/15-implementation-rules.md](fintech/15-implementation-rules.md) | Rules P1–P15, PR checklist |
| [fintech/16-acceptance-criteria.md](fintech/16-acceptance-criteria.md) | FT-01..FT-30 |

## Plan, decisions, checklists, evidence

- [plan/week-3-plan.md](plan/week-3-plan.md)
- [adr/](adr/) — ADR-001..005
- [checklists/](checklists/) — payment-data field, webhook change, vendor review, production access, evidence collection
- [evidence/register.md](evidence/register.md) — SOC 2-style evidence register
- [qa/ft-test-log.md](qa/ft-test-log.md) — manual test evidence
- [learning-notes/](learning-notes/)
