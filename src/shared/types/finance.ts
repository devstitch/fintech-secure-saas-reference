/** Client-safe Finance shapes (mirror server Finance DTOs). */

export type FinancePaymentRow = {
  invoiceId: string;
  accountId: string;
  stripeInvoiceId: string;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  status: string;
  failureCode: string | null;
  date: string;
};

export type FinanceDisputeRow = {
  disputeId: string;
  accountId: string;
  invoiceId: string | null;
  stripeDisputeId: string;
  amountCents: number;
  currency: string;
  status: string;
  reason: string | null;
  openedAt: string;
};

export type FinanceBillingAddress = {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
} | null;

export type FinanceCustomerView = {
  accountId: string;
  legalName: string;
  email: string;
  billingAddress: FinanceBillingAddress;
  stripeCustomerId: string | null;
  entitlement: string;
  graceUntil: string | null;
  subscription: {
    status: string;
    planCode: string;
    planName: string;
    currentPeriodEnd: string;
    cancelAtPeriodEnd: boolean;
  } | null;
  paymentStatus: {
    status: string;
    failureCode: string | null;
    failureReason: string | null;
  } | null;
  card: {
    brand: string;
    last4: string;
    expMonth: number;
    expYear: number;
  } | null;
  kycStatus: string;
  invoices: Array<{
    id: string;
    stripeInvoiceId: string;
    date: string;
    amountDueCents: number;
    amountPaidCents: number;
    currency: string;
    status: string;
    failureCode: string | null;
    hostedInvoiceUrl: string | null;
  }>;
};

export type FinanceRefundRequestRow = {
  id: string;
  accountId: string;
  invoiceId: string;
  amountCents: number;
  reasonCode: string;
  status: string;
  requestedById: string;
  needsSecondApprover: boolean;
  createdAt: string;
};

/** Enriched queue row for /finance/refunds (FH7). */
export type FinanceRefundQueueItem = FinanceRefundRequestRow & {
  customerName: string;
  invoiceDate: string | null;
  currency: string;
  refundableCents: number;
};

/** Filename for reconciliation CSV — IDs/dates only, never customer names (FH6-T2). */
export function reconciliationFilename(fromIso: string, toIso: string): string {
  return `reconciliation-${fromIso.slice(0, 10)}-${toIso.slice(0, 10)}.csv`;
}
