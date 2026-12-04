/** Client-safe Support shapes (mirror server Support DTO — no amounts, address, or invoice URLs). */

export type SupportLookupRow = {
  accountId: string;
  legalName: string;
  maskedEmail: string;
  entitlement: string;
};

export type SupportInvoiceStatusRow = {
  id: string;
  status: string;
  date: string;
};

export type SupportCustomerView = {
  accountId: string;
  legalName: string;
  email: string;
  entitlement: string;
  graceUntil: string | null;
  subscription: {
    status: string;
    planCode: string;
    planName: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
  } | null;
  paymentStatus: { status: string; failureReason: string | null } | null;
  card: { brand: string; last4: string } | null;
  kycStatus: string;
  invoices: SupportInvoiceStatusRow[];
  /** Optional — status/time only when the server provides it. */
  lastWebhook?: { processedAt: string | null; status: string } | null;
};
