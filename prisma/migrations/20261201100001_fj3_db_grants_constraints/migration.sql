-- FJ3: least-privilege grants for the FinTech domain + defence-in-depth constraints.
-- sf_app is the role the running app uses (DATABASE_URL). sf_migrator owns the tables (DDL).
-- Financial history is never deleted by the app: no DELETE on accounts, subscriptions,
-- invoices, refund requests, disputes, webhook events or outbox effects (FJ3 build step 2).

-- Read + write, never delete.
GRANT SELECT, INSERT, UPDATE ON TABLE
  "Account",
  "Plan",
  "Subscription",
  "Invoice",
  "RefundRequest",
  "Dispute",
  "WebhookEvent",
  "OutboxEffect",
  "KycCheck"
  TO sf_app;
REVOKE DELETE, TRUNCATE ON TABLE
  "Account",
  "Plan",
  "Subscription",
  "Invoice",
  "RefundRequest",
  "Dispute",
  "WebhookEvent",
  "OutboxEffect",
  "KycCheck"
  FROM sf_app;

-- Display-only card metadata is replaced when the customer changes card (Stripe Portal) and may be
-- removed when the payment method is detached, so the app may delete it.
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "PaymentMethodDisplay" TO sf_app;
REVOKE TRUNCATE ON TABLE "PaymentMethodDisplay" FROM sf_app;

-- Audit stays SELECT/INSERT only (FJ1 grants + append-only trigger); re-stated for clarity.
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE "AuditEvent" FROM sf_app;

-- Defence in depth (P1): the display column can only ever hold four digits, never a full card number.
ALTER TABLE "PaymentMethodDisplay"
  ADD CONSTRAINT "PaymentMethodDisplay_last4_digits" CHECK ("last4" ~ '^[0-9]{4}$'),
  ADD CONSTRAINT "PaymentMethodDisplay_exp_month_range" CHECK ("expMonth" BETWEEN 1 AND 12),
  ADD CONSTRAINT "PaymentMethodDisplay_exp_year_range" CHECK ("expYear" BETWEEN 2000 AND 2100);

-- Money is non-negative integer cents with a lower-case ISO 4217 code.
ALTER TABLE "Plan"
  ADD CONSTRAINT "Plan_amount_positive" CHECK ("amountCents" > 0),
  ADD CONSTRAINT "Plan_currency_iso" CHECK ("currency" ~ '^[a-z]{3}$'),
  ADD CONSTRAINT "Plan_interval_known" CHECK ("interval" IN ('month', 'year'));
ALTER TABLE "Invoice"
  ADD CONSTRAINT "Invoice_amounts_non_negative" CHECK ("amountDueCents" >= 0 AND "amountPaidCents" >= 0),
  ADD CONSTRAINT "Invoice_currency_iso" CHECK ("currency" ~ '^[a-z]{3}$');
ALTER TABLE "RefundRequest"
  ADD CONSTRAINT "RefundRequest_amount_positive" CHECK ("amountCents" > 0);
  -- Requester != approver applies only ABOVE the dual-approval threshold (F07, ADR-004), a value
  -- the database does not know, so that rule lives in the refund service (FJ12), not here.
ALTER TABLE "Dispute"
  ADD CONSTRAINT "Dispute_amount_non_negative" CHECK ("amountCents" >= 0),
  ADD CONSTRAINT "Dispute_currency_iso" CHECK ("currency" ~ '^[a-z]{3}$');
ALTER TABLE "WebhookEvent"
  ADD CONSTRAINT "WebhookEvent_attempts_non_negative" CHECK ("attempts" >= 0);
