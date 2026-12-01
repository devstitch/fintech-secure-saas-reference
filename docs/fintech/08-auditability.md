# F08 — Auditability

Important financial and administrative actions leave a reliable trail that answers: **who** did it, **what** they did, **to which resource**, **when**, and **whether it succeeded** — without copying unnecessary sensitive data into the audit record.

## 1. Event structure

```
id · at (timestamp) · actorType (user | system | stripe_webhook | job) · actorId · actorRole
action · resourceType · resourceId · result (success | failure | denied)
metadata (allowlisted keys only: reasonCode, stripeObjectId, amountCents for refunds, previousState, newState, requestId, eventId)
ip · requestId · prevHash · hash
```

Example:

```
actor: user 3f2a… (FINANCE) · action: refund_created · resource: payment pi_… · at: 2026-12-03T10:41:12Z
result: success · metadata: { refundId: re_…, amountCents: 1500, reasonCode: "duplicate", approvedBy: user 91bc… }
```

Never in audit metadata: card data (even last4), full billing address, KYC document data, free-text notes containing customer data, raw Stripe objects.

## 2. Action catalogue

| Category | Actions |
|---|---|
| Subscriptions | `checkout_session_created`, `checkout_completed`, `subscription_created`, `subscription_updated`, `subscription_cancel_requested`, `subscription_cancelled`, `subscription_reactivated`, `entitlement_changed`, `entitlement_manual_override` |
| Payments | `payment_succeeded`, `payment_failed`, `payment_action_required`, `dispute_opened` |
| Refunds | `refund_requested`, `refund_approved`, `refund_rejected`, `refund_created`, `refund_succeeded`, `refund_failed` |
| Webhooks | `webhook_signature_invalid`, `webhook_dead_lettered`, `webhook_replayed` |
| Access & admin | `login_success`, `login_failure`, `mfa_*`, `step_up_success`, `role_changed`, `user_deactivated`, `admin_access` (elevated/sensitive admin view), `access_review_exported` |
| Data access | `customer_lookup` (query HMAC + result count), `financial_details_viewed` (staff viewing a customer's billing details), `reconciliation_exported` |
| KYC | `kyc_submitted`, `kyc_status_changed`, `kyc_manual_review_decided` |
| Denials | `access_denied` (attempted action) |

## 3. Integrity

Carried from the platform: append-only (DB privileges), hash chain (`prevHash`/`hash`), `npm run audit:verify`, daily anchor stored outside the DB. Audit writes for state changes happen in the same transaction as the change; staff reads of financial details are audited before data is returned.

## 4. Answering the Friday question

For any sensitive action we can show: the audit row (actor, action, resource, time, result), the related webhook inbox row (for payment events), the Stripe object ID to cross-check in the Stripe dashboard, and chain verification status — with no card data or unnecessary NPI exposed.
