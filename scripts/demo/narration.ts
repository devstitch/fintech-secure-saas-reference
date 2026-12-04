/**
 * Demo video narration (FH12). One entry per beat; the recorder shows the text as a caption and
 * plays the generated voice clip at the moment the beat starts. Synthetic personas only.
 * Keep it factual: every claim here is something the app really does.
 */
export const NARRATION = {
  // ---- Intro -------------------------------------------------------------------------------
  intro1:
    "This is FinTech Secure SaaS: a subscription product where customers pay with Stripe, in test mode only, and every financial action is checked, limited by role, and audited.",
  intro2:
    "Three rules drive the design. Card data never touches our servers. Access comes only from verified server state, never from what the browser says. And staff see only what their role needs.",
  landing:
    "This is the public pricing page. Plans and prices come from our own database, not from the browser, so a user cannot change what they pay.",

  // ---- Customer ----------------------------------------------------------------------------
  custTitle: "Part one: the customer journey.",
  register:
    "Dana is a new customer. She registers with an email and a password. All users in this demo are synthetic, on the example dot test domain.",
  login:
    "She signs in. Customers do not need multi-factor authentication, but every staff role does, as we will see later.",
  billingEmpty:
    "Her billing page shows no subscription yet. Everything on this page is read from our server, scoped to her own account only.",
  pricing:
    "She chooses the Starter plan. The server creates a Stripe Checkout session with the price from our database, her own Stripe customer, and an idempotency key.",
  stripePage:
    "Now we are on Stripe's hosted checkout page. Card details are typed only here, on Stripe's domain. Our application never sees, stores, or logs a card number.",
  stripeCard:
    "We use Stripe's standard test card: four two, four two, repeated. Any future expiry date and any security code.",
  success:
    "Stripe sends her back to our success page. But this redirect proves nothing. The page waits until our server has received and verified Stripe's signed webhook.",
  successActive:
    "The webhook arrived, its signature was checked on the raw body, it was stored in an inbox, and processed idempotently. Only now is her access active.",
  billingActive:
    "Her billing page now shows the active plan, the invoice, and only the card brand and last four digits. No full card number exists anywhere in our system.",
  portal:
    "To update her card, she opens the Stripe Customer Portal. Again, card entry happens only on Stripe's pages.",
  portalBack: "She returns to our application.",
  cancel:
    "She can cancel at the end of the billing period. This is a dangerous action, so it uses a confirmation dialog.",
  cancelled:
    "Her access continues until the period ends. Nothing is cut off early, and the change came back from Stripe through a webhook.",
  reactivate: "She changes her mind and reactivates. Again, one click, confirmed by Stripe's webhook.",
  kyc:
    "Next, identity verification. Our product uses a hosted provider flow. Documents and selfies never reach our servers. We keep only a reference, a status, and reason codes.",
  kycProvider:
    "This stand-in page plays the provider's hosted flow for the demo. When it finishes, the provider sends a signed webhook to our server, just like Stripe does.",
  kycPending:
    "Dana sees only a neutral status: pending. A customer never sees internal reason codes such as a possible sanctions match.",
  graceIntro:
    "Now meet a second customer, Bob, whose renewal payment failed.",
  grace:
    "Bob is in a grace period. He keeps access for a limited time, and the banner sends him to the Stripe portal to fix his payment method.",
  notFound:
    "What if Bob tries to open the finance area by typing the address? He gets Not Found, exactly as if the page did not exist. We do not reveal which staff areas exist.",

  // ---- Support -----------------------------------------------------------------------------
  supTitle: "Part two: Support.",
  supLogin:
    "Sam works in Support. After the password, staff must use multi-factor authentication.",
  mfaEnrol:
    "This is Sam's first login, so he enrols an authenticator app by scanning this QR code. Recovery codes are shown once.",
  mfaCode: "He types the six digit code from his authenticator to finish.",
  supLookup:
    "Support looks up a customer by email. The search terms are sent in the request body, not in the URL, so they do not end up in browser history or server logs.",
  supDetail:
    "Support sees a limited view: identity, plan, payment status, card brand and last four, and verification status. No billing address and no amounts beyond what they need. Opening this page is itself audited.",
  supRefund:
    "Dana asked for a partial refund. Support can request a refund, with an amount and a reason code, but cannot approve it.",
  supRefundDone:
    "The request is now waiting in the Finance queue. The amount is checked on the server against what was actually captured.",
  supNotFound: "If Support tries to open the Finance area, it simply does not exist for them.",

  // ---- Finance -----------------------------------------------------------------------------
  finTitle: "Part three: Finance.",
  finLogin: "Fatima works in Finance. She also enrols multi-factor authentication on first login.",
  finDash:
    "The Finance dashboard lists payments and disputes. Finance sees amounts and billing details that Support cannot.",
  finQueue:
    "This is the refund queue. For this demo the dual approval threshold is lowered to ten dollars, so this fifteen dollar request needs an approver who is not the requester. Sam requested it, so Fatima may approve.",
  finApprove:
    "Approving moves money, so three things are required: she types the word REFUND, she confirms the amount, which cannot exceed what was paid, and she passes a step-up check.",
  finStepUp:
    "Step-up means re-entering her password and a fresh authenticator code. It is valid for five minutes, for actions like refunds, exports, and overrides.",
  finApproved:
    "The refund is sent to Stripe with an idempotency key, so a retry can never refund twice. Stripe's refund webhook then updates the status.",
  finCustomer:
    "Finance can open the full customer view, with invoices and amounts. This read of financial details is written to the audit trail before the data is returned.",
  finExport:
    "Finance can export a reconciliation file: identifiers, amounts and statuses only, never card data. Exports also require step-up.",
  finAudit:
    "Finance has its own audit view, limited to financial actions. Metadata is allow-listed: no free-text notes and no card data.",
  finNotFound: "And the Admin area does not exist for Finance.",

  // ---- Admin -------------------------------------------------------------------------------
  admTitle: "Part four: Admin.",
  admLogin: "Alex is the administrator, and also enrols multi-factor authentication.",
  admHome: "The admin home links to users, webhooks, identity reviews, access reviews and the audit trail.",
  admUsers:
    "Users and roles. Role changes, deactivation and MFA resets all need step-up and a confirmation, and an admin can never lock themselves out.",
  admWebhooks:
    "This is the webhook inbox. Every Stripe event we received, its type, status and attempts. Payloads are not stored. Failed events retry with backoff and finally go to a dead letter state, where an admin can replay them with a reason.",
  admKyc:
    "Dana's verification came back for manual review. The admin decides with a reason code. Dana will only ever see verified or needs more information.",
  admKycDone: "The decision is recorded and audited.",
  admAccess:
    "For the quarterly access review, the admin exports every user, role and MFA status. This export needs step-up too.",
  admOverride:
    "Bob's payment is late, but Finance confirmed a bank transfer. The admin can apply a manual, time-boxed entitlement override, with a reason and an expiry date of at most thirty days.",
  admOverrideConfirm: "It requires typing OVERRIDE and passing step-up.",
  admOverrideDone:
    "Bob now has access until the expiry, clearly flagged as a manual override. The audit records the previous state, grace, and the new state, active.",
  admAudit:
    "Finally the audit trail. Every financial and admin action is here, written in the same database transaction as the change itself. Each event is hash-chained to the previous one, so any edit or deletion breaks the chain, and this badge shows the chain was verified.",

  // ---- Closing -----------------------------------------------------------------------------
  outro1:
    "To recap. Card data stays on Stripe. Access comes only from verified, signed webhooks. Each role sees only what it needs, and sensitive actions need step-up and confirmation.",
  outro2:
    "Every financial and admin action is audited, and all of it is covered by automated security tests, from FT one to FT thirty. Thanks for watching.",
} as const;

export type BeatId = keyof typeof NARRATION;
