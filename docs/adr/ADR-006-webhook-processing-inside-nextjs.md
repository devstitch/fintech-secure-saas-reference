# ADR-006: Webhook processing and scheduled jobs run inside the Next.js server

- Status: Proposed (awaiting architecture review)
- Date: 2026-12-01 (FJ1)

## Context

ADR-003 requires the webhook endpoint to verify, record in the inbox and return 2xx quickly, with processing done afterwards by a worker that retries with backoff and dead-letters. docs/fintech/05 also needs scheduled work: GRACE → SUSPENDED after `graceUntil`, expiry of manual entitlement overrides, and the daily reconciliation. The stack is fixed to one Next.js app for UI and API (CLAUDE.md); the team decided the backend is Next.js Route Handlers only, with no separate worker service.

## Decision

- `POST /api/webhooks/stripe` verifies the signature on the raw body, inserts the inbox row, returns 200, then schedules processing of that event with `after()` from `next/server`. Stripe gets its 2xx before any processing starts (W4).
- `src/instrumentation.ts` (Node runtime only) starts an in-process poller when the server boots. It claims `RECEIVED`/`RETRY` events whose `nextAttemptAt` is due with `SELECT … FOR UPDATE SKIP LOCKED`, and on timers runs the grace, override-expiry and reconciliation jobs.
- `after()` is an optimisation, not the guarantee: if the process dies before or during it, the event is still `RECEIVED` in the inbox and the poller picks it up. Correctness rests on the inbox + idempotent handlers (ADR-003), never on `after()` completing.
- No new HTTP endpoint is added, so docs/fintech/14 is unchanged. Tests call the processor and jobs directly.

## Alternatives

| Option | Pros | Cons |
|---|---|---|
| Separate worker process (`npm run worker`, second Compose service) | Clear isolation; worker can scale separately | Second process to deploy and monitor; team chose Route Handlers only |
| Cron-triggered internal route (shared secret) | Works on serverless hosting | Adds an endpoint not in F14; another secret; cron is a new moving part |
| Process synchronously in the webhook request | Simplest | Slow 2xx → Stripe timeouts and retries (rejected in ADR-003) |

## Security consequences

- No new network surface: nothing to authenticate besides the existing Stripe-signed endpoint.
- Several app instances are safe: `SKIP LOCKED` lets each claim different events; handlers stay idempotent (W5–W8) and side effects go through the outbox.
- Job and processing failures are logged with event ID, type, attempt and error class only (W14).

## Other consequences

- Requires a long-running Node server (`next start` / the Docker image). On serverless hosting the poller would not run; that deployment would need the cron alternative and a new ADR.
- The poller must be disabled in tests and during `next build` (it is started only when the runtime is `nodejs` and `NODE_ENV` is not `test`).
- Implemented in FJ8 (processor, retries, dead-letter) and FJ9 (grace / override jobs).
