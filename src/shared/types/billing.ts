/** Client-safe customer billing shapes (mirror of server DTOs — never include account IDs). */

export const ENTITLEMENT_STATES = [
  "NONE",
  "PENDING_ACTIVATION",
  "ACTIVE",
  "GRACE",
  "SUSPENDED",
  "CANCELS_AT_PERIOD_END",
  "CANCELLED",
] as const;

export type EntitlementState = (typeof ENTITLEMENT_STATES)[number];

export type CustomerCardDisplay = {
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
};

export type CustomerSubscriptionSummary = {
  status: string;
  planCode: string;
  planName: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
};

export type CustomerBillingView = {
  entitlement: string;
  graceUntil: string | null;
  subscription: CustomerSubscriptionSummary | null;
  card: CustomerCardDisplay | null;
  paymentFailure: string | null;
};

export type CustomerInvoiceRow = {
  id: string;
  date: string;
  periodStart: string;
  periodEnd: string;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  status: string;
  hostedInvoiceUrl: string | null;
};
