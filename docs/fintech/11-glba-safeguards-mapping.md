# F11 — GLBA Safeguards Rule → Engineering Support

This maps the elements of the FTC Safeguards Rule (16 CFR 314.4) to what FinTech Secure SaaS provides. It **supports** a client's information security program; it is not a compliance attestation. Whether GLBA applies to the client is a legal determination.

| Safeguards Rule element (314.4) | Engineering support in FinTech Secure SaaS | Evidence |
|---|---|---|
| (a) Qualified individual oversees the program | Client role; we provide reports and escalation paths | Decision log D-06 |
| (b) Written risk assessment | Technical risk register ([F13](13-risk-register.md)) as input | Risk register, review dates |
| (c)(1) Access controls, least privilege | Roles, scoped queries, step-up, separation of duties ([F07](07-access-control.md)) | Role matrix export, FT-17..FT-23 |
| (c)(2) Inventory of data, systems, personnel | Data inventory ([F02](02-data-inventory-classification.md)), vendor map ([F04](04-vendor-boundary-map.md)) | Docs + evidence register |
| (c)(3) Encryption in transit and at rest | TLS everywhere; managed storage encryption; field encryption for high-risk NPI | Config checks, FT-29 |
| (c)(4) Secure development practices | PR review, CI security checks, threat modelling | PRs, CI runs |
| (c)(5) Multi-factor authentication | MFA for staff; offered to customers | MFA config, FT-21 |
| (c)(6) Secure disposal of customer information | Retention policy + deletion job (client sets periods) | Deletion records |
| (c)(7) Change management | Branch protection, required reviews, deploy records | GitHub settings, deploy log |
| (c)(8) Monitor and log user activity, detect unauthorised access | Audit log, alerts (refund spikes, bulk lookups, repeated denials) | Audit samples, alert config |
| (d) Regular testing (continuous monitoring or annual pen test + vulnerability scans) | Security test suite in CI, dependency/container scans; pen test is a client/organisation decision | CI history |
| (e) Staff training | Docs, learning notes (organisation) | Training records |
| (f) Oversee service providers | Vendor boundary map, vendor review checklist | Vendor reviews |
| (g) Evaluate and adjust the program | Weekly/release reviews, ADRs | Review reports |
| (h) Written incident response plan | Escalation runbook (below) | Runbook |
| (i) Report to the board (annually) | Organisational | — |
| (j) Notify the FTC of notification events (≥ 500 consumers, unencrypted, ≤ 30 days) | Detection, scoping queries (how many consumers, which data, encrypted or not, key exposure), fast escalation | Incident record |

## Incident escalation runbook (engineering part)

1. **Contain**: revoke/rotate keys (Stripe restricted key, webhook secret), disable affected accounts/features, block abusive IPs.
2. **Preserve**: audit rows with chain hashes, webhook inbox rows, logs, deploy history, snapshots.
3. **Scope** with queries: which accounts, which fields, encrypted or not, whether encryption keys were exposed.
4. **Escalate** to the DevStitch security lead and the client's qualified individual/compliance contact within the agreed window (D-06). Card-data concerns also go to the client's acquirer/Stripe per contract — the client decides.
5. Say "potential incident". Engineering does not decide whether it is a notification event or which notices are required.
