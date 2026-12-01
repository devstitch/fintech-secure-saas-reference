# F06 — Webhook Security & Reliability

A webhook is not `POST /stripe-webhook → update subscription`. It is an **untrusted, at-least-once, unordered** message that must be **verified, recorded, deduplicated, processed idempotently, retried safely and recoverable**.

## 1. Design

```mermaid
sequenceDiagram
  participant S as Stripe
  participant E as /api/webhooks/stripe
  participant I as webhook_events (inbox)
  participant W as Processor (worker)
  participant A as Stripe API
  participant D as App DB + Audit
  S->>E: POST event (raw body + Stripe-Signature)
  E->>E: verify signature on RAW body (endpoint secret, timestamp tolerance)
  alt invalid signature
    E-->>S: 400 (no processing) + security log (no payload)
  else valid
    E->>I: INSERT (stripe_event_id UNIQUE, type, object_id, created, status=RECEIVED)
    note over I: duplicate evt_ id → unique conflict → already recorded
    E-->>S: 200 quickly
  end
  W->>I: claim next RECEIVED/RETRY (SELECT … FOR UPDATE SKIP LOCKED)
  W->>A: retrieve current object (subscription / invoice)
  W->>D: apply idempotent state change + audit (one transaction)
  W->>I: status=PROCESSED (or RETRY with backoff, or DEAD after N attempts)
```

## 2. Rules

| # | Rule | Why |
|---|---|---|
| W1 | Verify the `Stripe-Signature` header against the **raw, unmodified request body** using the official SDK and the endpoint secret, before anything else | Without verification anyone can POST a fake "payment succeeded" event |
| W2 | Reject invalid signatures with **400**; never process, never log the payload | Stops forged events; 4xx stops pointless retries |
| W3 | Record the event in an **inbox** with a **unique constraint on `stripe_event_id`** before returning 200 | Duplicate deliveries are detected at the database level |
| W4 | Return **2xx quickly**; do the work asynchronously in a worker | Stripe expects a fast response; slow handlers cause timeouts and retries |
| W5 | Handlers are **idempotent**: re-running an event yields the same state and no extra side effects (no second activation, credit, email, invoice, order) | At-least-once delivery and our own retries |
| W6 | Side effects (emails, credits) use an **outbox** keyed by `(event_id, effect)` so each happens once | Duplicate communications |
| W7 | For state, **fetch the current object** from Stripe and compare `updated` timestamps; ignore stale snapshots | Out-of-order events |
| W8 | Some duplicates arrive as **different events for the same object change**; dedupe effects by `(object_id, type, target state)` too | Stripe notes separate Event objects can be generated for the same change |
| W9 | Processing failures → `RETRY` with exponential backoff (max N, e.g. 8 attempts) → `DEAD` (dead-letter) with sanitised error | Temporary DB/API failures must not lose events |
| W10 | **Recovery tooling**: list Stripe events missed during an outage (`delivery_success=false`) and enqueue them; admin replay of a `DEAD` event (step-up, audited) | Outages longer than Stripe's retry window, bugs fixed later |
| W11 | Subscribe the endpoint to **only the event types we handle** | Less load, less data |
| W12 | Webhook route is excluded from session auth and Origin/CSRF checks but **only** accepts POST with a valid signature; optional IP allowlist of Stripe webhook IPs at the edge | Correct exemption without opening a hole |
| W13 | Roll the webhook signing secret periodically and on suspicion; support two secrets during rotation | Secret hygiene |
| W14 | Log: event ID, type, status, attempt, latency, error class — **never** the payload or object fields | No NPI/card metadata in logs |
| W15 | Separate endpoints/secrets per environment (test vs live); the app refuses a live-mode event in non-production | Environment separation |

## 3. Inbox table

`webhook_events`: `id`, `provider` (`stripe`), `stripe_event_id` (unique), `type`, `object_id`, `livemode`, `stripe_created_at`, `received_at`, `status` (`RECEIVED`/`PROCESSING`/`PROCESSED`/`RETRY`/`DEAD`/`IGNORED`), `attempts`, `next_attempt_at`, `last_error` (sanitised code/message), `processed_at`. No payload column (store only fields needed to process; the worker re-fetches the object).

## 4. Webhook history (for staff and evidence)

Admin (full) and Finance (financial event types) can view: event ID, type, object ID, received/processed times, attempts, status, sanitised error. Admin can replay `DEAD` events (step-up, reason, audited). Daily metrics (received, processed, retries, dead) feed the evidence register ([F12](12-soc2-controls-evidence.md)).

## 5. Local and CI testing

- Local: `stripe listen --forward-to localhost:3000/api/webhooks/stripe` and `stripe trigger <event>`.
- Tests construct signed payloads with the SDK's test header helper and a test secret; invalid-signature, duplicate, out-of-order, failing-DB and retry cases are automated (FT-05 – FT-12).
