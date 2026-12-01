# F12 — SOC 2 Readiness: Controls → Evidence

> A secure system is not enough. A company may also need **evidence** that security controls exist and are being followed.

SOC 2 reports are issued by a CPA firm against the AICPA Trust Services Criteria. **Security** (common criteria) is always in scope; Availability, Processing Integrity, Confidentiality and Privacy are added when relevant. Type I looks at design at a point in time; Type II at operating effectiveness over a period — which means evidence must be **generated continuously**, not assembled the week before the audit.

## 1. Control → evidence register

| ID | Control | TSC area | Evidence (where it comes from) | Automated? |
|---|---|---|---|---|
| C-01 | Production access is limited to named individuals with MFA | Security (logical access) | Cloud IAM export, DB role list, Stripe team list, MFA settings screenshot/export, quarterly access-review record | Export script + signed review |
| C-02 | Access is reviewed quarterly and removed on role change/departure | Security | `npm run evidence:access-review` output, reviewer sign-off, offboarding tickets | Partly |
| C-03 | All production changes are reviewed and tested | Security (change management) | GitHub PRs with approvals, branch-protection settings, CI results, deployment records | Yes |
| C-04 | Security tests run on every change | Security | CI runs for `test:security` (FT suite), CodeQL, dependency and secret scans | Yes |
| C-05 | Secrets are stored in a secret manager and never in code | Security | Secret-manager inventory, gitleaks CI history, push-protection setting | Yes |
| C-06 | Card data never enters our systems | Security / Confidentiality | Architecture doc, CSP + script inventory, FT-01..FT-04 results, DB schema (no card fields), log scans | Yes |
| C-07 | Payment webhooks are verified and processed exactly once | Processing Integrity | Webhook tests FT-05..FT-12, inbox metrics (received/processed/dead), sample audit trail | Yes |
| C-08 | Subscription access matches Stripe's billing state | Processing Integrity | Daily reconciliation job report (mismatches = 0 or explained) | Yes |
| C-09 | Refunds require Finance role, step-up and dual approval above threshold | Security / Processing Integrity | Policy code + tests FT-19, FT-20, audit samples of refunds with approvers | Yes |
| C-10 | Sensitive financial actions are audited and the log is tamper-evident | Security (monitoring) | Audit samples, `audit:verify` daily result, anchor files | Yes |
| C-11 | Production data is backed up and restorable | Availability | Backup configuration, backup logs, quarterly restore test record | Partly |
| C-12 | Environments are separated; live keys never outside production | Security / Confidentiality | Boot-check tests FT-29, env inventory, Stripe test/live separation | Yes |
| C-13 | Vendors that receive customer data are reviewed | Security (vendor management) | Vendor map, completed vendor reviews, Stripe AOC/SOC reports on file (client) | Manual |
| C-14 | Incidents are escalated per runbook | Security (incident response) | Runbook, incident records, tabletop exercise notes | Manual |
| C-15 | No sensitive data in logs | Confidentiality | Canary/log-scan tests FT-26..FT-28, redaction config | Yes |

## 2. Evidence register

`docs/evidence/register.md` lists every evidence item: control ID, what, where stored, how produced (script/manual), frequency, owner role, last collected. `npm run evidence:collect` produces dated exports into `evidence-exports/` (git-ignored; uploaded to the client's evidence store or compliance platform), e.g.:

- `role-matrix-<date>.csv` (from policy definitions)
- `users-and-roles-<date>.csv` (app users, roles, MFA status — no NPI beyond names/emails as required)
- `webhook-metrics-<date>.json`
- `audit-verify-<date>.json`
- `ci-security-runs-<date>.json` (via GitHub API)

## 3. Three examples for Friday

| Control | Evidence |
|---|---|
| Production access requires MFA | IAM/MFA configuration export + quarterly access review record |
| All production deployments are reviewed | GitHub PR with reviewer approval + CI results + deployment record |
| Production data is backed up | Backup configuration + backup logs + restore test record |
