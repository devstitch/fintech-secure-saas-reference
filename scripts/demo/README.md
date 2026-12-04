# Demo video (FH12)

Automated, narrated walkthrough of all four roles, recorded from a real browser against the local
app in **Stripe TEST MODE** with synthetic `@example.test` personas.

- `narration.ts` — the script: one line per beat (caption + voice).
- `voice.ts` — generates the voice clips with `edge-tts` (`en-US-AndrewNeural`), cached by text hash.
  The narration text is sent to Microsoft's online TTS service; it holds demo copy only.
- `record-demo.ts` — Playwright drives the app: real login, real MFA enrolment (codes computed from
  the enrolment URI), Stripe-hosted Checkout with the 4242 test card, Customer Portal, refunds with
  step-up, admin override, audit. Captions, a role chip and a cursor marker are drawn with CSSOM
  (the app's CSP stays on). Writes the video and `timeline.json`.
- `compose.mjs` — mixes the clips onto the video at their cue times → MP4 (H.264/AAC).
- `reset-demo-db.sh` — fresh **local** demo DB (drops the dev Postgres volume), migrate, seed, sync plans.

Everything it writes goes to `../secureflow-fintech-private/demo/` — never into the repo.

## Run

Prereqs: `.env` with a Stripe **test** key, Docker, Chrome, `ffmpeg`, Python with `edge-tts`, the
Stripe CLI, and the seed password in `../secureflow-fintech-private/local-seed-password.txt`.
For the dual-approval scene set `REFUND_DUAL_APPROVAL_THRESHOLD_CENTS=1000` (the narration says the
threshold is lowered for the demo).

```bash
bash scripts/demo/reset-demo-db.sh
stripe listen --events checkout.session.completed,customer.subscription.created,customer.subscription.updated,customer.subscription.deleted,invoice.paid,invoice.payment_failed,invoice.payment_action_required,charge.refunded,refund.updated,charge.dispute.created --forward-to "$APP_ORIGIN/api/webhooks/stripe"
npx next dev -p 3001            # APP_ORIGIN in .env must match
npx tsx scripts/demo/record-demo.ts            # --only=customer,support --headed
node scripts/demo/compose.mjs ../secureflow-fintech-private/demo/<run>
```

Sections depend on earlier state (Dana's payment → Support's refund request → Finance approval),
so `--only=` is for debugging after a full or partial run on the same DB.

The KYC mock's hosted URL (`/kyc/mock`) has no page in the app; the recorder stands in for the
provider page (labelled "simulated") and sends the signed provider webhook itself.
