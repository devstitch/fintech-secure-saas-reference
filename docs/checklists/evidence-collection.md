# Checklist — Evidence Collection

## Monthly
- [ ] `npm run evidence:collect` — role matrix, users/roles/MFA, webhook metrics, audit verify, reconciliation summary, CI security runs
- [ ] Upload exports to the client's evidence store; record in [evidence/register.md](../evidence/register.md)
- [ ] Review webhook DEAD events and reconciliation mismatches; record outcomes

## Quarterly
- [ ] Access review (app users, Stripe team, cloud IAM, DB roles) — reviewer signs off; removals done
- [ ] Restore test into isolated environment; verification queries; record result
- [ ] Rotate webhook signing secret and restricted API keys (or record why not)
- [ ] Review script inventory and CSP for billing pages
- [ ] Review vendor list

## Per release
- [ ] PRs approved, CI green (security suite included), deployment record kept
