# Checklist — Vendor Review

## Technical (engineering)
- [ ] Exact data sent and received (field list); can we send less?
- [ ] Does it receive card data, financial NPI or identity data?
- [ ] Integration point is a single server-side module; credentials restricted to needed permissions
- [ ] Webhooks signed and verified; inbox/idempotency pattern applied
- [ ] Scripts it adds to our pages (CSP and script-inventory impact; never on billing pages without review)
- [ ] Data region, retention, deletion, training use, subprocessors
- [ ] Kill switch and behaviour when disabled
- [ ] Row added to [F04](../fintech/04-vendor-boundary-map.md)

## Contract & compliance (client)
- [ ] Security reports on file (e.g. PCI AOC, SOC 2 report) — requested by the client
- [ ] Contract terms: confidentiality, incident notice, data return/deletion
- [ ] Decision recorded in the decision log ([F01](../fintech/01-compliance-boundary-and-discovery.md))
