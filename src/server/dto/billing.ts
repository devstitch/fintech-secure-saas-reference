import "server-only";

import type { AccountView } from "@/server/repos/accounts.repo";

/**
 * Role DTOs (FJ4, docs/fintech/07 §2–3, docs/fintech/02 §4, P10). The ONLY shapes that leave
 * the server for billing data. Each view is built field by field (never spread), so a new DB
 * column can never leak by accident; key-set tests pin every view (FJ4-T2/T3, FT-18, FT-27).
 */

/** Friendly text for Stripe failure codes — never the raw Stripe message (docs/fintech/02 §3). */
const FAILURE_TEXT = new Map<string, string>(Object.entries({
  card_declined: "Your card was declined.",
  insufficient_funds: "Your card has insufficient funds.",
  expired_card: "Your card has expired.",
  incorrect_cvc: "The card's security code was incorrect.",
  processing_error: "The payment could not be processed. Please try again.",
  authentication_required: "Your bank needs you to confirm this payment.",
}));

export function friendlyFailure(code: string | null | undefined): string | null {
  if (!code) return null;
  return FAILURE_TEXT.get(code) ?? "The payment did not go through. Please update your payment method.";
}

/** a****@example.test — Support/Finance search results (FJ0 decision A9). */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  return `${local.slice(0, 1)}${"*".repeat(Math.max(local.length - 1, 1))}@${domain}`;
}

const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

function currentSubscription(a: AccountView) {
  const s = a.subscriptions[0];
  return s
    ? {
        status: s.stripeStatus,
        planCode: s.plan.code,
        planName: s.plan.name,
        currentPeriodEnd: s.currentPeriodEnd.toISOString(),
        cancelAtPeriodEnd: s.cancelAtPeriodEnd,
      }
    : null;
}

function latestInvoice(a: AccountView) {
  return a.invoices[0] ?? null;
}

function effectiveEntitlement(a: AccountView, now: Date): string {
  if (a.overrideState && a.overrideExpiresAt && a.overrideExpiresAt > now) return a.overrideState;
  return a.entitlement;
}

// ---- Customer (own account) -------------------------------------------------------------------

export function toCustomerBillingView(a: AccountView, now = new Date()) {
  const card = a.paymentMethodDisplay;
  const last = latestInvoice(a);
  return {
    entitlement: effectiveEntitlement(a, now),
    graceUntil: iso(a.graceUntil),
    subscription: currentSubscription(a),
    card: card ? { brand: card.brand, last4: card.last4, expMonth: card.expMonth, expYear: card.expYear } : null,
    paymentFailure: last?.status === "open" ? friendlyFailure(last.failureCode) : null,
  };
}
export type CustomerBillingView = ReturnType<typeof toCustomerBillingView>;

export function toCustomerInvoiceList(a: AccountView) {
  return a.invoices.map((i) => ({
    id: i.id,
    date: i.createdAt.toISOString(),
    periodStart: i.periodStart.toISOString(),
    periodEnd: i.periodEnd.toISOString(),
    amountDueCents: i.amountDueCents,
    amountPaidCents: i.amountPaidCents,
    currency: i.currency,
    status: i.status,
    hostedInvoiceUrl: i.hostedInvoiceUrl,
  }));
}

// ---- Support -----------------------------------------------------------------------------------

/** Identity, subscription + payment status, brand + last4, KYC status, invoice STATUS + dates only. */
export function toSupportCustomerView(a: AccountView, now = new Date()) {
  const card = a.paymentMethodDisplay;
  const last = latestInvoice(a);
  return {
    accountId: a.id,
    legalName: a.legalName,
    email: a.owner.email,
    entitlement: effectiveEntitlement(a, now),
    graceUntil: iso(a.graceUntil),
    subscription: currentSubscription(a),
    paymentStatus: last ? { status: last.status, failureReason: friendlyFailure(last.failureCode) } : null,
    card: card ? { brand: card.brand, last4: card.last4 } : null,
    kycStatus: a.kycChecks[0]?.status ?? "NOT_STARTED",
    // D-04 default (docs/fintech/01): status and dates only — no amounts, no download links.
    invoices: a.invoices.map((i) => ({ id: i.id, status: i.status, date: i.createdAt.toISOString() })),
  };
}
export type SupportCustomerView = ReturnType<typeof toSupportCustomerView>;

// ---- Finance -----------------------------------------------------------------------------------

export function toFinanceCustomerView(a: AccountView, now = new Date()) {
  const card = a.paymentMethodDisplay;
  const last = latestInvoice(a);
  return {
    accountId: a.id,
    legalName: a.legalName,
    email: a.owner.email,
    billingAddress: a.billingAddress ?? null,
    stripeCustomerId: a.stripeCustomerId,
    entitlement: effectiveEntitlement(a, now),
    graceUntil: iso(a.graceUntil),
    subscription: currentSubscription(a),
    paymentStatus: last ? { status: last.status, failureCode: last.failureCode, failureReason: friendlyFailure(last.failureCode) } : null,
    card: card ? { brand: card.brand, last4: card.last4, expMonth: card.expMonth, expYear: card.expYear } : null,
    kycStatus: a.kycChecks[0]?.status ?? "NOT_STARTED",
    invoices: a.invoices.map((i) => ({
      id: i.id,
      stripeInvoiceId: i.stripeInvoiceId,
      date: i.createdAt.toISOString(),
      amountDueCents: i.amountDueCents,
      amountPaidCents: i.amountPaidCents,
      currency: i.currency,
      status: i.status,
      failureCode: i.failureCode,
      hostedInvoiceUrl: i.hostedInvoiceUrl,
    })),
  };
}
export type FinanceCustomerView = ReturnType<typeof toFinanceCustomerView>;

// ---- Admin -------------------------------------------------------------------------------------

/** Name, email, entitlement, KYC status — no card, no invoices, no amounts (F07: no routine financial access). */
export function toAdminAccountRef(a: AccountView, now = new Date()) {
  return {
    accountId: a.id,
    legalName: a.legalName,
    email: a.owner.email,
    entitlement: effectiveEntitlement(a, now),
    kycStatus: a.kycChecks[0]?.status ?? "NOT_STARTED",
  };
}
export type AdminAccountRef = ReturnType<typeof toAdminAccountRef>;

// ---- Search results (A9) ----------------------------------------------------------------------

export type LookupRow = { accountId: string; legalName: string; email: string; entitlement: string };

export function toLookupResult(role: "SUPPORT" | "FINANCE" | "ADMIN", row: LookupRow) {
  if (role === "ADMIN") return { accountId: row.accountId, legalName: row.legalName, email: row.email };
  return { accountId: row.accountId, legalName: row.legalName, maskedEmail: maskEmail(row.email), entitlement: row.entitlement };
}
