# Checklist — Webhook Handler Change

- [ ] Event type added to the endpoint's subscription list **only if handled** (and removed when no longer handled)
- [ ] Signature verification still happens on the raw body before anything else
- [ ] Inbox insert before 2xx; unique `stripe_event_id`
- [ ] Handler is idempotent: running it twice gives the same state and no extra effects
- [ ] Order-tolerant: fetches current object / compares `updated` timestamps
- [ ] Side effects (email, credits, orders) go through the outbox `(event_id, effect)`
- [ ] Failure path: throws → RETRY with backoff → DEAD with sanitised error
- [ ] Audit event for the state change (in the same transaction)
- [ ] No payload or object fields in logs
- [ ] Tests: valid, invalid signature, duplicate, concurrent duplicate, out-of-order, DB failure, replay
- [ ] Local check with `stripe trigger <event>`
