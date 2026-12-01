# ADR-001: Separate FinTech repository on the SecureFlow platform baseline

- Status: Accepted
- Date: Week 3, Monday

## Context

The original SecureFlow repository holds the secure-engineering baseline and a healthcare module with PHI. The FinTech module brings different data (payment references, financial NPI), a different provider boundary (Stripe), and a different evidence story (PCI scope, SOC 2).

## Decision

Create a separate repository that starts from the SecureFlow **platform** pieces (Next.js app structure, `withApi()`, policy, sessions/MFA/step-up, hash-chained audit, logging, config, field crypto, CI) and adds the FinTech domain. The healthcare module is not copied.

## Alternatives

| Option | Pros | Cons |
|---|---|---|
| Add FinTech as a module in the same repo | One codebase | Mixes PHI and financial contexts; muddies PCI-scope explanation; harder to show to FinTech clients |
| Start from scratch | Clean | Re-solves platform problems; loses proven patterns |

## Security consequences

- Clear, small scope statement: "this codebase never contains PHI and never contains cardholder data".
- Platform fixes must be ported deliberately between repos (track in both changelogs).
