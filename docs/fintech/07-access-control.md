# F07 — Access Control in a FinTech Product

Same platform rules as before: central `can()`, deny by default, server-side authorization on every request, scoped queries, 404 for invisible resources, role-specific DTOs. **A hidden button is not access control.**

## 1. Roles

| Role | Purpose | MFA |
|---|---|---|
| `CUSTOMER` | Own account, plan, payment status, invoices, payment method (via Stripe Portal), cancellation | Optional (offered) |
| `SUPPORT` | Help customers: identity, masked payment details, payment/subscription status, limited troubleshooting; can **request** (not execute) refunds | Required |
| `FINANCE` | Payment records, invoices, refunds (create/approve), disputes, reconciliation exports | Required + step-up for refunds/exports |
| `ADMIN` | Users/roles, access reviews, webhook operations, configuration, audit — **no routine access to financial details** | Required + step-up |
| Developers | **No production financial-data access** by default ([F09](09-secrets-environments-production-access.md)) | — |

## 2. Access matrix

| Action / data | Customer | Support | Finance | Admin |
|---|---|---|---|---|
| View own account, plan, entitlement | ✔ | — | — | — |
| Look up a customer (POST search by email/account ID) | ✘ | ✔ (minimal results) | ✔ | ✔ (name + email only) |
| Customer identity (name, email) | Own | ✔ | ✔ | ✔ |
| Billing address | Own | ✘ | ✔ | ✘ |
| Subscription status, plan, period end | Own | ✔ | ✔ | ✔ |
| Payment status + failure reason (friendly) | Own | ✔ | ✔ | ✘ |
| Card brand + last4 + exp month/year | Own | ✔ (brand + last4 only) | ✔ | ✘ |
| Invoice list with amounts | Own | Status/dates only | ✔ | ✘ |
| Download invoice (Stripe hosted URL) | Own | ✘ | ✔ | ✘ |
| Change payment method | Own (Stripe Portal) | ✘ | ✘ | ✘ |
| Cancel at period end | Own | ✔ (on request, reason) | ✔ | ✘ |
| Immediate cancellation | ✘ | ✘ | ✔ (step-up, reason) | ✘ |
| Refund request | ✘ | ✔ (creates pending request) | ✔ | ✘ |
| Refund execute / approve | ✘ | ✘ | ✔ (step-up; dual approval over threshold; requester ≠ approver) | ✘ |
| Disputes | ✘ | ✘ | ✔ | ✘ |
| Reconciliation export | ✘ | ✘ | ✔ (step-up, audited) | ✘ |
| Webhook history | ✘ | ✘ | Read (financial types) | ✔ |
| Webhook replay | ✘ | ✘ | ✘ | ✔ (step-up, reason) |
| KYC status | Own | ✔ | ✔ | ✔ |
| KYC review decision | ✘ | ✘ | ✘ | ✔ (or compliance reviewer role if the client adds one) |
| Users, roles, MFA reset | ✘ | ✘ | ✘ | ✔ (step-up; not own role) |
| Access review export | ✘ | ✘ | ✘ | ✔ |
| Audit log | ✘ | ✘ | Financial events | ✔ |
| Manual entitlement override | ✘ | ✘ | ✘ | ✔ (step-up, reason, expiry; flagged "manual override") |

## 3. Rules

1. **Isolation by account**: customers see only their own account; every customer-facing query is scoped by the session's account ID; IDs from the client are never trusted.
2. **Support sees less than Finance**: Support DTO excludes amounts history, billing address, invoice downloads, refund execution, exports.
3. **Separation of duties**: refunds above threshold need two different Finance users; Admin cannot execute refunds; Finance cannot change roles.
4. **Step-up** (password + TOTP within 5 minutes) for refunds, immediate cancellation, exports, role changes, webhook replay, manual overrides.
5. **Removed or demoted users lose access immediately**: sessions invalidated on role change/deactivation.
6. **Authorization failures don't leak**: 404 for resources the user cannot see (e.g. another customer's invoice), generic 403 messages for actions.
7. **Admin "elevated access"** to financial details is not a routine feature; if the client requires it, implement as time-boxed elevated access with reason and audit (like emergency access in the healthcare module).

Decision record: [ADR-004](../adr/ADR-004-roles-refunds-separation-of-duties.md)
