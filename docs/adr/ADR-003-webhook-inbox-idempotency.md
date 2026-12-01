# ADR-003: Webhook inbox, idempotent worker, outbox and recovery

- Status: Accepted
- Date: Week 3, Tuesday

## Context

Stripe webhooks are delivered at least once, may arrive out of order, are retried for a limited time, and can occasionally produce separate events for the same change. A naive handler can double-activate accounts, send duplicate emails or lose events during outages.

## Decision

- Endpoint: verify signature on the raw body → insert into `webhook_events` (unique `stripe_event_id`) → return 2xx.
- Worker: claim with `FOR UPDATE SKIP LOCKED`, fetch the current object from Stripe, apply idempotent transitions and audit in one transaction, emit side effects via an outbox keyed `(event_id, effect)`.
- Retries with backoff → dead-letter; admin replay and recovery from Stripe's events list (audited, step-up).
- Daily reconciliation compares entitlements with Stripe subscriptions.

## Alternatives

| Option | Pros | Cons |
|---|---|---|
| Synchronous processing in the request | Simple | Timeouts, retries, duplicate effects |
| Redis-only dedupe | Fast | Volatile; weaker evidence trail |
| External event gateway | Managed dedupe/replay | New vendor in the data path; vendor review needed |

## Security consequences

- Forged events rejected (FT-05); duplicates and reordering harmless (FT-06..FT-08); failures recoverable (FT-09..FT-11).
- The inbox doubles as evidence for "payment events are processed exactly once" (C-07).
