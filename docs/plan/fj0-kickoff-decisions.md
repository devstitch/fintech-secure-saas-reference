# FJ0 kickoff — engineering decisions for review

Decided by the server workstream (Junaid) on 2026-12-01. Items that change the API contract or data model need architecture-review approval in the phase PR that implements them. Compliance decisions stay in the [decision log](../fintech/01-compliance-boundary-and-discovery.md) (D-02..D-06 remain *pending*; code only reads them as config defaults).

| # | Question | Decision | Lands in | Needs approval |
|---|---|---|---|---|
| A1 | Where does webhook processing run? | Inside Next.js: `after()` + in-process poller from `instrumentation.ts` | FJ8 | Yes — [ADR-006](../adr/ADR-006-webhook-processing-inside-nextjs.md) |
| A2 | What is a "payment" for refunds? | An `Invoice` row. `RefundRequest.paymentId` → `invoiceId`; idempotency key `refund:<invoiceId>:<refundRequestId>`. F14/F05 updated in the same PR | FJ3 | Yes — F14 change |
| A3 | "Amount ≤ captured" | Refundable = `amountPaidCents` − refunds pending/approved/succeeded on that invoice, checked inside the approval transaction | FJ12 | — |
| A4 | Idempotency keys (P9) | Refunds keyed by the refund request id (stable across client retries, FT-20); checkout `checkout:<accountId>:<planId>:<client nonce>`; cancel/reactivate by request id | FJ6/FJ10/FJ12 | — |
| A5 | Disputes have no table | Add minimal `Dispute` (stripeDisputeId, invoiceId, amountCents, status, reason, createdAt), filled by `charge.dispute.created` | FJ3 | Yes — F14 change |
| A6 | Refund status | Lifecycle on `RefundRequest.status`: PENDING_APPROVAL, APPROVED, REJECTED, SUBMITTED, SUCCEEDED, FAILED. No separate Refund table | FJ3/FJ12 | — |
| A7 | Free-text notes | Stored on the request row only; never in audit metadata (enforced by the audit metadata allowlist since FJ1) | FJ1 ✔ | — |
| A8 | Admin view of a customer | Search result only (name, email, entitlement, KYC status); no new endpoint | FJ11 | — |
| A9 | Search result fields | Support/Finance: accountId, name, masked email, entitlement; Admin: name + email; max 10 results | FJ11 | — |
| A10 | `webhook_signature_invalid` rows | actorType `system`, metadata reason class only; IP rate limit on the webhook route | FJ7 | — |
| A11 | Repeated payment failures | `graceUntil` set on the first failure only; cleared on `invoice.paid` | FJ9 | — |
| A12 | Manual override precedence | Unexpired override wins; a job clears expired overrides (`entitlement_changed`) | FJ9 | — |
| A13 | Emails | Mock mailer behind the outbox; no email vendor | FJ8 | — |
| A14 | Stripe API version | Pinned in `stripe-client.ts` | FJ2 | — |
| A15 | gitleaks vs documented Stripe test cards in docs | Path-scoped allowlist for those documented numbers only (FT-28) | FJ15 | — |
| A16 | CODEOWNERS placeholders | Replace with real handles when the GitHub repo exists | when remote exists | — |
| D-04 default | Support invoice visibility | Status + dates only until the client decides | FJ4/FJ11 | Client decision pending |
