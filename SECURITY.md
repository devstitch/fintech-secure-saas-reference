# Security Policy

FinTech Secure SaaS is a **learning reference implementation** that runs against **Stripe test mode** with synthetic data. It is not a production system and must never be connected to live payment keys.

## Reporting a vulnerability

Do not open a public issue. Use GitHub's **private vulnerability reporting** (Security tab → "Report a vulnerability") with the location, reproduction steps and expected impact.

## Rules for this repository

- No live Stripe keys (`sk_live_`, `rk_live_`, `pk_live_`), webhook secrets or real customer data — ever. Secret scanning with push protection is enabled and CI blocks Stripe key patterns.
- No real card numbers anywhere, including tests, fixtures, screenshots and issues. Only Stripe's documented test card numbers, and only inside Stripe-hosted pages.
- Every fixed vulnerability gets a regression test in `tests/security/`.
