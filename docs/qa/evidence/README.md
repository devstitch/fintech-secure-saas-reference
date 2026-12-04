# QA evidence (screenshots)

Allowed location for committed UI evidence screenshots and notes.

## Policy (FH11 / docs/fintech/02 §5)

- Screenshots and evidence images belong **only** under `docs/qa/evidence/`.
- Use **synthetic** fixtures only (`@example.test`, Stripe test cards typed only into Stripe).
- Do **not** commit screenshots under `tests/`, `public/`, or ad-hoc `screenshots/` folders.
- `npm run check:screenshots` fails if evidence lands outside this directory or contains non-synthetic markers.
