# F15 — Implementation Rules (P1–P15)

Platform rules (server-only boundary, `withApi()`, central policy, DTOs, audit, logging, secrets) apply as in [00-baseline-and-scope.md](../00-baseline-and-scope.md). These add the payment/FinTech rules. Every PR is reviewed against them.

| Rule | Requirement |
|---|---|
| **P1** | No card data in our systems: no request field, column, log, fixture, snapshot or metadata may hold PAN, CVC, PIN or track data. Card entry only on Stripe-hosted pages. |
| **P2** | Only `src/server/payments/stripe-client.ts` imports the Stripe SDK; only server code calls Stripe; the secret key never reaches the client. |
| **P3** | Checkout Sessions are created server-side with the price from our DB, the caller's own Stripe Customer, internal IDs in metadata, and an idempotency key. |
| **P4** | Access is granted only from **verified server state** (processed webhook or server-side Stripe read) — never from the success redirect or client claims. |
| **P5** | The Stripe webhook verifies the signature on the **raw body** before any other work; invalid → 400, no processing, no payload in logs. |
| **P6** | Every webhook is recorded in the inbox (unique `stripe_event_id`) before 2xx; processing happens in the worker. |
| **P7** | Handlers are idempotent and order-tolerant (fetch current object, compare timestamps); side effects go through the outbox (once per event/effect). |
| **P8** | Failures retry with backoff and end in a dead-letter state with a sanitised error; recovery and replay tools exist and are audited. |
| **P9** | Every Stripe write call (refund, cancel, session create) uses an idempotency key derived from our own request ID. |
| **P10** | Role DTOs per F07: Support never receives finance-only fields; Admin never receives financial details by default; customers only their own account. |
| **P11** | Refunds: Finance only, step-up, reason code, amount ≤ captured, dual approval above threshold (requester ≠ approver), audited at every step. |
| **P12** | Audit every financial and admin action in the same transaction; staff reads of a customer's financial details audited before return; no card data or unnecessary NPI in metadata. |
| **P13** | Live keys and live events are refused outside production; test keys refused in production; separate webhook secrets per environment. |
| **P14** | No analytics, tag managers or unreviewed third-party scripts on billing or staff pages; CSP allowlists only Stripe domains required for Checkout; script inventory kept current. |
| **P15** | Every control has a test with its FT ID; evidence-producing scripts are kept working (they are part of the product). |

## PR checklist additions

- [ ] Does any new field, log line, fixture or Stripe metadata contain or resemble card data? (P1)
- [ ] Does access depend on anything the browser says (redirect, query param, client state)? (P4)
- [ ] Webhook changes: signature on raw body, inbox first, idempotent, order-tolerant, retry-safe? (P5–P8)
- [ ] Stripe write calls have idempotency keys? (P9)
- [ ] Role views unchanged or updated in F07 and tested? (P10)
- [ ] Financial/admin actions audited without sensitive metadata? (P12)
- [ ] New scripts on billing/staff pages? Script inventory + CSP updated? (P14)
- [ ] FT test IDs covered: ______

## Anti-patterns to reject

```ts
// ✘ trusting the redirect
if (searchParams.get("success") === "true") await grantAccess(accountId);

// ✘ price from the client
stripe.checkout.sessions.create({ line_items: [{ price: body.priceId, quantity: 1 }] });

// ✘ parsing before verifying (breaks signature verification and trusts unverified data)
const event = await request.json();  updateSubscription(event.data.object);

// ✘ non-idempotent side effect
await sendWelcomeEmail(user);  await grantCredits(user, 100);   // on every delivery

// ✘ logging payment objects
logger.info({ invoice }, "invoice paid");
```
