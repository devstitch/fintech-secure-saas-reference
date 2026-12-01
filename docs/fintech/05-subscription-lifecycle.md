# F05 — Subscription Lifecycle & Entitlements

Stripe is the billing engine; **FinTech Secure SaaS decides access**. Our entitlement state is derived only from verified webhooks or server-side Stripe API reads — never from the browser.

## 1. Entitlement states (ours)

| State | Meaning | Access |
|---|---|---|
| `NONE` | No subscription | Free/limited features only |
| `PENDING_ACTIVATION` | Checkout completed, payment not yet confirmed (e.g. async payment) | No paid features; "activating" message |
| `ACTIVE` | Paid and current | Full plan features |
| `GRACE` | Payment failed; within grace period (`BILLING_GRACE_PERIOD_DAYS`) | Full features + banner to update payment method |
| `SUSPENDED` | Grace period ended unpaid | Paid features off; data kept; banner |
| `CANCELS_AT_PERIOD_END` | Customer cancelled; still paid until period end | Full features until `currentPeriodEnd` |
| `CANCELLED` | Subscription ended | Paid features off |

## 2. Mapping Stripe subscription status → entitlement

| Stripe `subscription.status` | Our entitlement |
|---|---|
| `incomplete` | `PENDING_ACTIVATION` |
| `trialing` | `ACTIVE` (if trials used) |
| `active` (+ `cancel_at_period_end=false`) | `ACTIVE` |
| `active` (+ `cancel_at_period_end=true`) | `CANCELS_AT_PERIOD_END` |
| `past_due` | `GRACE` until `graceUntil`, then `SUSPENDED` |
| `unpaid` | `SUSPENDED` |
| `canceled`, `incomplete_expired` | `CANCELLED` |
| `paused` | `SUSPENDED` |

The mapping is one **pure function** (`src/server/billing/subscription-state.ts`) with a test for every row.

## 3. Events we handle (subscribe to exactly these)

| Event | What we do |
|---|---|
| `checkout.session.completed` | Link `cus_`/`sub_` to the account (by `client_reference_id`), set `PENDING_ACTIVATION` unless the subscription is already active; audit `checkout_completed` |
| `customer.subscription.created` / `.updated` / `.deleted` | Retrieve the subscription from Stripe (current state), apply the mapping, write audit `subscription_created` / `subscription_updated` / `subscription_cancelled` |
| `invoice.paid` | Record invoice; ensure `ACTIVE`; audit `payment_succeeded` |
| `invoice.payment_failed` | Record failure code; set `GRACE` with `graceUntil`; notify customer (no card data); audit `payment_failed` |
| `invoice.payment_action_required` | Notify customer to complete authentication on Stripe's hosted invoice page |
| `charge.refunded` / `refund.updated` | Update refund status; audit `refund_succeeded` / `refund_failed` |
| `charge.dispute.created` | Flag for Finance; audit `dispute_opened` |

## 4. Ordering

Events can arrive late, twice, or out of order. Handlers:
1. Never assume order. For subscription and invoice changes, **retrieve the current object from Stripe** and apply it, rather than applying the event snapshot blindly.
2. Keep `stripeUpdatedAt` / object version per subscription; ignore older snapshots when a newer state is already applied.
3. State transitions are idempotent: applying the same final state twice changes nothing and writes no second "activated" audit event.

## 5. Failed payments, grace and dunning

- `invoice.payment_failed` → `GRACE` (`graceUntil = now + BILLING_GRACE_PERIOD_DAYS`), banner + email "Update your payment method" with a link to the Customer Portal.
- Stripe Smart Retries / dunning settings are configured in Stripe; our app reacts to resulting events.
- A scheduled job moves `GRACE` → `SUSPENDED` after `graceUntil` if no `invoice.paid` arrived (re-checks Stripe before suspending).
- Recovery: `invoice.paid` → `ACTIVE`, banner removed.

## 6. Cancellation

- Customer cancels in our UI (confirmation) → server calls Stripe `cancel_at_period_end=true` → state `CANCELS_AT_PERIOD_END` after the webhook confirms.
- Immediate cancellation and refunds are staff actions ([F07](07-access-control.md)).
- Reactivation before period end: server sets `cancel_at_period_end=false`.

## 7. Refunds

Finance-only. Reason code required; amount ≤ captured amount; idempotency key `refund:<invoiceId>:<refundRequestId>` (stable across client retries; FJ0 decision A2/A4); **dual approval** above `REFUND_DUAL_APPROVAL_THRESHOLD_CENTS` (requester ≠ approver); step-up MFA; audit `refund_requested`, `refund_approved`, `refund_created`, `refund_succeeded`/`refund_failed`. Support can *request* a refund (creates a pending request) but cannot execute it.
