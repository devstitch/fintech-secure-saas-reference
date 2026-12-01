# ADR-005: Evidence collection built into the product

- Status: Accepted
- Date: Week 3, Thursday

## Context

Clients preparing for SOC 2 (especially Type II) need evidence that controls operate over time. Evidence assembled by hand before an audit is slow and unreliable.

## Decision

- Keep a control → evidence register ([F12](../fintech/12-soc2-controls-evidence.md), [evidence/register.md](../evidence/register.md)).
- Provide scripts that export evidence on a schedule: role matrix, users/roles/MFA, webhook metrics, audit-chain verification, reconciliation results, CI security runs.
- Exports contain no card data and minimal NPI; they are stored outside the repo (git-ignored) in the client's evidence store.

## Alternatives

| Option | Pros | Cons |
|---|---|---|
| Manual screenshots | No code | Inconsistent, easy to forget, hard to prove timing |
| Compliance platform only | Automated collection | Platform choice is the client's; our exports feed it either way |

## Security consequences

- Evidence exports become sensitive artefacts themselves → access-controlled, audited (`access_review_exported`, `reconciliation_exported`).
