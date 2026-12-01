# Checklist — Adding a Payment / Financial Data Field

- [ ] **Is it card data?** PAN, CVC, PIN, track data → **stop. Not allowed.**
- [ ] **Purpose:** which workflow needs it? Can we use a Stripe reference or retrieve it on demand instead of storing it?
- [ ] **Class** recorded in [F02](../fintech/02-data-inventory-classification.md): Payment-Reference / Financial-NPI / Identity-NPI / Operational
- [ ] **Role visibility** decided for Customer, Support, Finance, Admin ([F07](../fintech/07-access-control.md)) and DTO tests updated
- [ ] **Storage:** plain, field-encrypted, or not stored
- [ ] **Logs:** never logged; redaction path added if it could appear in an object
- [ ] **Audit:** viewing/changing it by staff is audited (no value in metadata)
- [ ] **Stripe metadata:** not copied there (metadata = internal IDs only)
- [ ] **Exports:** included only if needed; reconciliation export schema updated and reviewed
- [ ] **Retention:** covered by the retention policy
- [ ] **Tests:** FT data-exposure tests cover it
