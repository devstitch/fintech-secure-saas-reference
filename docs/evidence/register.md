# Evidence Register

One row per evidence item. Exports are stored outside the repository (client evidence store / compliance platform). Never include card data; keep NPI to the minimum the control needs.

| Control | Evidence item | How produced | Frequency | Owner role | Last collected | Location |
|---|---|---|---|---|---|---|
| C-01 | Production IAM / DB roles / Stripe team list + MFA settings | Cloud/Stripe exports + `evidence:access-review` | Quarterly | Architecture reviewer | | |
| C-02 | Access review sign-off + removals | Review record | Quarterly | Architecture reviewer | | |
| C-03 | PR approvals, branch protection, deploy records | GitHub API export | Monthly | Server workstream | | |
| C-04 | CI security runs (FT suite, CodeQL, scans) | `evidence:collect` | Monthly | Server workstream | | |
| C-05 | Secret manager inventory, gitleaks history, push protection | Exports | Quarterly | Server workstream | | |
| C-06 | Architecture doc, CSP + script inventory, FT-01..FT-04 results, schema check | Docs + CI | Per release | Architecture reviewer | | |
| C-07 | Webhook metrics, FT-05..FT-12 results | `evidence:collect` | Monthly | Server workstream | | |
| C-08 | Reconciliation report | Daily job | Daily (summarised monthly) | Finance | | |
| C-09 | Refund audit samples with approvers, FT-19/FT-20 | Audit export | Monthly | Finance | | |
| C-10 | `audit:verify` results, anchors | Daily job | Daily | Server workstream | | |
| C-11 | Backup config, backup logs, restore test record | Exports + record | Quarterly | Operations | | |
| C-12 | Env inventory, FT-29 results | Docs + CI | Per release | Architecture reviewer | | |
| C-13 | Vendor reviews | Checklist | On change | Product owner | | |
| C-14 | Runbook, incident records, tabletop notes | Docs | Semi-annual | Product owner | | |
| C-15 | Log-scan results FT-26..FT-28, redaction config | CI | Per release | QA | | |
