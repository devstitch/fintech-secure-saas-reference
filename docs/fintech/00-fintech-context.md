# F00 — FinTech Context: PCI DSS, Tokenization, GLBA, SOC 2, KYC/AML

> **Engineering reference, not legal, compliance or audit advice.** It explains vocabulary so engineers can recognise payment and financial-data risk and turn requirements into controls. Which rules apply, which SAQ a merchant files, and whether an incident must be reported are decisions for the client's compliance team, QSA/auditor and counsel — see [F01](01-compliance-boundary-and-discovery.md).

## 1. The scenario

FinTech Secure SaaS is a SaaS product with paid subscriptions. A **customer** creates an account, selects a plan, pays with Stripe, receives access, and views their payment/subscription status. **Support**, **Finance** and **Admin** staff view payment status and masked payment information, review subscription state and perform authorised actions. The system keeps **audit history**, **webhook history** and **clear provider boundaries**. A KYC step (mock provider) shows how identity-verification workflows are built.

## 2. PCI DSS vocabulary

| Term | Meaning (engineering view) |
|---|---|
| **PCI DSS** | Security standard for any entity that stores, processes or transmits cardholder data or sensitive authentication data. Current version: **v4.0.1** |
| **PAN** | Primary Account Number — the card number |
| **Cardholder data (CHD)** | PAN, plus cardholder name, expiry date and service code when stored with the PAN |
| **Sensitive authentication data (SAD)** | Full track data, card verification code (CVV/CVC), PINs. **Must never be stored after authorisation** — not even encrypted |
| **CDE** | Cardholder Data Environment — people, processes and systems that store, process or transmit CHD/SAD, plus systems connected to them |
| **PCI scope** | Everything that is in, connected to, or can affect the security of the CDE. Smaller scope = fewer requirements to meet and prove |
| **Tokenization** | Replacing the PAN with a non-sensitive reference (token) that is useless outside the provider |
| **Service provider** | A business that stores, processes or transmits card data for others (e.g. Stripe is validated as a PCI Level 1 service provider) |
| **SAQ** | Self-Assessment Questionnaire. **SAQ A** fits merchants that fully outsource card collection to a validated provider (hosted page / provider iframe); **SAQ A-EP** when the merchant's page can affect the payment page; **SAQ D** when card data passes through merchant systems |
| **ROC** | Report on Compliance — written by a Qualified Security Assessor (QSA) for larger merchants/service providers |
| **AOC** | Attestation of Compliance — the signed statement that accompanies a SAQ or ROC |

Things to remember:
- PCI compliance is **shared**: Stripe is responsible for its environment; the merchant remains responsible for its own, including the pages that send customers to payment.
- In January 2025 the PCI SSC revised **SAQ A**: it removed requirements 6.4.3 and 11.6.1 (payment-page script controls) from the questionnaire and added an **eligibility criterion** — the merchant must confirm its site is not susceptible to attacks from scripts that could affect its e-commerce systems. The requirements themselves remain in PCI DSS. Practical consequence for us: keep a **script inventory and strict CSP** on the pages that start checkout, even with hosted Checkout ([F03](03-payment-architecture-pci-scope.md)).
- Using Stripe Checkout/Elements/mobile SDKs typically qualifies a merchant for SAQ A; passing raw card numbers through your own code typically means SAQ D. **The client and its assessor decide the SAQ**; we design to make SAQ A defensible.

## 3. Tokenization in one picture

| Never in our systems | What our app stores instead |
|---|---|
| `4242 4242 4242 4242` (PAN), CVC, full expiry, magnetic stripe/track data, PIN | `cus_…` (Stripe Customer ID), `pm_…` (PaymentMethod ID), `sub_…` (Subscription ID), `pi_…` / `in_…` (PaymentIntent / Invoice IDs), status, amounts, **card brand + last4 + expiry month/year** only if returned by Stripe and needed for display |

Brand/last4 are not PAN, but they are still **financial NPI** — show them only to roles that need them and never log them.

## 4. GLBA (Gramm-Leach-Bliley Act) — engineering view

- GLBA governs how **financial institutions** handle consumers' **nonpublic personal information (NPI)**. The FTC's **Safeguards Rule** (16 CFR Part 314) requires covered non-bank financial institutions to run an information security program with specific elements (qualified individual, risk assessment, access controls, encryption in transit and at rest, MFA, secure development, monitoring/logging, vendor oversight, incident response, change management, data disposal).
- Since **13 May 2024**, covered institutions must notify the FTC as soon as possible and **no later than 30 days** after discovering a "notification event" — unauthorised acquisition of **unencrypted** customer information involving **500 or more consumers**; information counts as unencrypted if the key was also accessed.
- Whether the client is a "financial institution" under GLBA is a **legal question** (lenders, payment/money services, financial advisors, some FinTechs). Engineering assumes NPI may be in scope and designs controls that map to the Safeguards Rule ([F11](11-glba-safeguards-mapping.md)).

Examples of NPI in FinTech products: account and payment information, transaction history, income and eligibility data, application data, identity documents and verification results, any information collected through a financial-service workflow.

## 5. SOC 2 vocabulary

| Term | Meaning |
|---|---|
| **SOC 2** | An AICPA attestation report on a service organisation's controls, issued by a CPA firm |
| **Trust Services Criteria (TSC)** | AICPA's criteria: **Security** (the common criteria — always included), plus optional **Availability**, **Processing Integrity**, **Confidentiality**, **Privacy** |
| **Control** | A specific practice that meets a criterion ("production access requires MFA") |
| **Evidence** | Proof that the control exists and operates (IAM config, access review record, PR approvals, CI logs, restore test record) |
| **Type I** | Design of controls at a point in time |
| **Type II** | Design **and operating effectiveness** over a period (commonly 6–12 months) — needs evidence collected continuously |
| **CPA attestation** | The independent auditor's opinion; DevStitch does not issue it |

The key shift: **a secure system is not enough; you must be able to show evidence that controls exist and are followed** ([F12](12-soc2-controls-evidence.md)).

## 6. KYC / AML vocabulary (awareness)

| Term | Meaning |
|---|---|
| **KYC** | Know Your Customer — verifying who a customer is |
| **AML** | Anti-Money Laundering — programs to detect and prevent money laundering |
| **CIP** | Customer Identification Program — minimum identity data and verification steps |
| **CDD** | Customer Due Diligence — understanding the customer and risk |
| **Beneficial ownership** | Identifying individuals who own/control a business customer |
| **Identity verification** | Document/selfie/data checks, usually by a vendor |
| **Sanctions screening** | Checking names against sanctions lists |
| **Transaction monitoring** | Detecting suspicious activity patterns |
| **Case management** | Operations workflow for reviewing alerts and exceptions |
| **SAR** | Suspicious Activity Report — filed by the institution; **never disclosed to the customer** |

Our role: integrate and implement the workflow securely, reliably and auditably. The compliance decisions belong to the client's compliance team, their KYC provider and legal advisors ([F10](10-kyc-aml-awareness.md)).

## 7. Primary references

- PCI SSC — Document library (PCI DSS v4.0.1, SAQs): https://www.pcisecuritystandards.org/document_library/
- PCI SSC — SAQ A updates for merchants: https://blog.pcisecuritystandards.org/important-updates-announced-for-merchants-validating-to-self-assessment-questionnaire-a
- PCI SSC — FAQ on SAQ A eligibility criteria: https://blog.pcisecuritystandards.org/faq-clarifies-new-saq-a-eligibility-criteria-for-e-commerce-merchants
- Stripe — Integration security guide: https://docs.stripe.com/security/guide
- Stripe — Manage webhook endpoints (duplicates, retries, best practices): https://docs.stripe.com/events/manage-webhook-endpoints
- Stripe — Guide to PCI compliance: https://stripe.com/guides/pci-compliance
- FTC — Safeguards Rule, 16 CFR 314.4: https://www.law.cornell.edu/cfr/text/16/314.4
- Federal Register — Safeguards Rule notification amendment (2023): https://www.federalregister.gov/documents/2023/11/13/2023-24412/standards-for-safeguarding-customer-information
- AICPA — 2017 Trust Services Criteria (revised points of focus 2022): https://www.aicpa.org/resources/download/get-the-2017-trust-services-criteria
