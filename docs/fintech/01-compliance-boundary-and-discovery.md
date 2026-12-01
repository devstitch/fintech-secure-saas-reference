# F01 — Compliance Boundary & Discovery Questions

Engineering builds controls and produces evidence. The client's compliance team, QSA/auditor, KYC provider and counsel make **compliance determinations**. We translate *business/compliance requirement → engineering requirement* without presenting ourselves as legal or compliance counsel.

## 1. Who decides what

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

## 2. Discovery questions (product owner runs these with the client)

### Payments & PCI
1. Does the application directly handle card data anywhere (web, mobile, phone/support, imports)?
2. Which payment provider is used, and which integration (hosted Checkout, Elements, custom form, mobile SDK)?
3. Are you trying to minimise PCI scope? Which SAQ do you file today, and who is your acquirer/QSA?
4. Who maintains the pages that start checkout, and which third-party scripts run on them?

### Financial data & GLBA
5. What sensitive financial or customer information does the application store (payment status, invoices, bank details, income, eligibility, identity documents)?
6. Are you a financial institution under GLBA, and who is your designated qualified individual for the information security program?
7. Which vendors receive customer data (payment, KYC, email, analytics, support tools, data warehouse)?

### SOC 2 & controls
8. Are you already working toward SOC 2? Type I or II? Which Trust Services Criteria? Which auditor/compliance platform?
9. Which controls already exist (MFA, access reviews, change management, backups, incident response, vendor management)?
10. Who currently has production access, and how is it granted, reviewed and removed?

### Operations
11. Who can issue refunds and change subscriptions? Any amount limits or dual approval?
12. What should support agents be able to see? What must they never see?
13. Is there a compliance/legal advisor defining regulatory requirements? Who is our escalation contact for incidents, and within how many hours?
14. Which parts are expected from the engineering team versus the compliance team?

### KYC (if applicable)
15. Which KYC provider, which checks (document, selfie, database, sanctions), and which outcomes need manual review?
16. How long must KYC data be retained, and who may view identity documents?

## 3. Decision log

| # | Question | Decision | Decided by (role) | Date | Engineering impact |
|---|---|---|---|---|---|
| D-01 | Integration type | Stripe-hosted Checkout + Customer Portal (default) | Client + engineering | | SAQ A-oriented design |
| D-02 | Refund limits / dual approval threshold | *pending* (default 200.00) | Client finance | | `REFUND_DUAL_APPROVAL_THRESHOLD_CENTS` |
| D-03 | Grace period after failed payment | *pending* (default 7 days) | Client product/finance | | `BILLING_GRACE_PERIOD_DAYS` |
| D-04 | Support visibility of invoices | *pending* | Client compliance | | Support DTO |
| D-05 | KYC provider and retention | *pending* | Client compliance | | KYC adapter, retention policy |
| D-06 | Incident notice window to client | *pending* | Contract | | Runbook SLA |

## 4. Language rules

- "This architecture **supports** SAQ A eligibility", never "we are PCI compliant".
- "We collect evidence **for** SOC 2", never "SOC 2 certified" (SOC 2 is an attestation report, not a certification we grant).
- "**Potential** incident — escalated for determination".
- Never state that a vendor is "compliant"; state its validated status (e.g. Stripe's AOC) and what data flows to it.
