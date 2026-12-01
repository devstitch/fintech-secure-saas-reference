# ADR-004: Customer/Support/Finance/Admin roles and refund separation of duties

- Status: Accepted
- Date: Week 3, Monday

## Context

Support needs to help customers without seeing all financial information. Finance needs payment records and refunds. Admins manage access but should not routinely see financial details. Refunds move money and are a fraud target.

## Decision

- Four roles with dedicated DTOs (matrix in [F07](../fintech/07-access-control.md)).
- Support can request refunds; only Finance executes them, with step-up MFA, reason code, amount limits and **dual approval** above a threshold (requester ≠ approver).
- Admin cannot execute refunds; Finance cannot change roles.
- Developers have no production financial-data access by default.

## Alternatives

| Option | Pros | Cons |
|---|---|---|
| Single "staff" role | Simple | Over-exposure, no separation of duties |
| Refunds by Support | Faster for customers | Fraud and error risk; weak control evidence |

## Security consequences

- FT-17..FT-23 cover isolation and role boundaries; refund controls produce clear evidence (C-09).
- Thresholds and policies are client decisions (D-02).
