# Week 3 UI demo script (FH12)

Stripe **TEST MODE only**. Synthetic `@example.test` personas. Never type card data into our app — only into Stripe-hosted Checkout / Portal.

**Prep (once):** `docker compose up -d db` → `npm run db:migrate` → `SEED_PASSWORD=… npm run db:seed` → `npm run stripe:sync-plans` → `stripe listen --forward-to localhost:3000/api/webhooks/stripe` → `npm run worker:webhooks` → `npm run build && npm run start` (or `npm run dev`).

Password is `SEED_PASSWORD` (never commit it). Staff complete MFA on first login (enroll TOTP).

---

## Customer (~7 min) — CU-A / CU-B

1. **Login as CU-A** (`cu-a@example.test`) → land on **Billing**. Point at entitlement badge **Active** and masked card (brand + last4 only).
2. Open **Pricing** → Start Checkout on Starter/Pro → Stripe-hosted page. Fill test card `4242 4242 4242 4242`, any future expiry, any CVC, any ZIP. Submit.
3. Return to **/billing/success** — say out loud: *access comes from webhooks / server state, not this redirect*. Wait until paid features unlock (**ACTIVE**).
4. **Billing** → Cancel at period end (DangerousActionDialog + typed confirm). Show status becomes cancels-at-period-end without immediate lockout.
5. **Logout. Login as CU-B** (`cu-b@example.test`) — **GRACE** banner, “Update payment method” opens **Customer Portal** (Stripe). Decline/test-clock story: renewal failure → grace → portal → ACTIVE after success webhook.
6. Attempt `/finance` or `/admin` as CU-B → **Not Found** (same as missing). No role names.

## Support (~6 min) — SUP-1

1. Login **SUP-1** (`sup-1@example.test`) + MFA → **Customer lookup**.
2. Search `cu-a@example.test` — terms stay in the form (not the URL). Open the customer.
3. Show limited view: entitlement, invoices summary, **no** billing address / full PAN.
4. Request a refund (reason code + amount ≤ refundable) — lands in Finance queue, Support cannot approve.
5. Optional: cancel-at-period-end assist. Hit `/finance` → Not Found.

## Finance (~8 min) — FIN-1 / FIN-2

1. Login **FIN-1** → Finance home: payments list, disputes strip, reconciliation export (step-up + dialog).
2. Open a customer finance view — billing address visible to Finance only; staff read audited.
3. **Refunds** queue. If FIN-1 requested a large refund (> dual threshold), Approve is **disabled** (“Another Finance user…”).
4. Login **FIN-2** → approve the same request: step-up, type `REFUND`, amount check, execute via Stripe test refund.
5. **Audit** (`/finance/audit`) — financial actions only; allowlisted metadata (no notes, no card data).
6. Attempt `/admin/users` → Not Found.

## Admin (~7 min) — ADM-1

1. Login **ADM-1** + MFA → Admin home.
2. **Users** — role change / deactivate / MFA reset via DangerousActionDialog + step-up (never self-lock).
3. **Webhooks** — inbox statuses, **no payloads**. Open Replay on a DEAD row without step-up → step-up gate. Recover window needs reason + step-up.
4. **Access review** export. **KYC** queue — decide with reason (customer never sees reason codes).
5. **Audit** — chain status + filters; metadata allowlist.
6. Entitlement override on an account — expires + reason, audited.

## Closing (1 min)

- Bundle / screenshot policy: `npm run check:bundle`, evidence only under `docs/qa/evidence`.
- Live Stripe e2e: `STRIPE_E2E=1 npm run test:e2e:stripe` with CLI forwarding.
- Default e2e: `npm run test:e2e` (live `@stripe` file self-skips unless `STRIPE_E2E=1`).
