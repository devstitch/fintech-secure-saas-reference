# F10 — KYC / AML Awareness & Workflow Prototype

We are **not** KYC/AML experts. We build the software workflow — secure, reliable and auditable — and integrate the provider. The client's compliance team, their KYC provider and legal advisors define the rules and make decisions.

## 1. Workflow (prototype with a mock provider)

```mermaid
stateDiagram-v2
  [*] --> NOT_STARTED
  NOT_STARTED --> SUBMITTED: customer submits identity info (provider-hosted flow)
  SUBMITTED --> PENDING: provider accepted the request
  PENDING --> APPROVED: provider result = pass
  PENDING --> FAILED: provider result = fail
  PENDING --> MANUAL_REVIEW: provider result = review / sanctions hit
  MANUAL_REVIEW --> APPROVED: reviewer decision (reason)
  MANUAL_REVIEW --> FAILED: reviewer decision (reason)
  FAILED --> SUBMITTED: retry allowed by policy
```

| Step | Engineering control |
|---|---|
| Collect identity data | Prefer the **provider-hosted** flow/SDK so documents and selfies go to the provider, not our servers |
| Provider result | Signed provider webhook → same inbox/idempotency pattern as Stripe ([F06](06-webhook-architecture.md)) |
| Store | Provider reference, status, reason codes, timestamps. **Not** document images or raw data by default |
| Gate features | Which features require `APPROVED` is a client policy decision (e.g. payouts) — implemented as an entitlement check |
| Manual review | Admin/compliance-reviewer queue with reason codes and decision notes; audited `kyc_manual_review_decided` |
| Customer messaging | Neutral status ("verification pending / needs more information"); never reveal sanctions hits or internal risk reasons; **never** tell a customer about a SAR |
| Retention | KYC records retained per client policy/regulation (decision D-05); deletion workflow when allowed |

## 2. Terms (quick reference)

KYC · AML · CIP · CDD · beneficial ownership · identity verification · sanctions screening · transaction monitoring · case management · SAR — definitions in [F00 §6](00-fintech-context.md).

## 3. Vendor review before a real provider

Data sent and returned, storage location/region, retention and deletion, subprocessor list, webhook signing, SDK script implications for our CSP, contract and responsibility split. Use [checklists/vendor-review.md](../checklists/vendor-review.md).
