/**
 * Top-level DTO keys allowed in Server → Client props / RSC payloads (FH11-T2 / FT-27).
 * Keep in sync with src/shared/types/* and server role DTOs.
 */

export const CUSTOMER_BILLING_KEYS = [
  "entitlement",
  "graceUntil",
  "subscription",
  "card",
  "paymentFailure",
] as const;

export const CUSTOMER_INVOICE_KEYS = [
  "id",
  "date",
  "periodStart",
  "periodEnd",
  "amountDueCents",
  "amountPaidCents",
  "currency",
  "status",
  "hostedInvoiceUrl",
] as const;

export const SUPPORT_CUSTOMER_KEYS = [
  "accountId",
  "legalName",
  "email",
  "entitlement",
  "graceUntil",
  "subscription",
  "paymentStatus",
  "card",
  "kycStatus",
  "invoices",
  "lastWebhook",
] as const;

/** Support must never receive these finance-only fields. */
export const SUPPORT_FORBIDDEN_KEYS = [
  "billingAddress",
  "stripeCustomerId",
  "amountDueCents",
  "amountPaidCents",
  "hostedInvoiceUrl",
] as const;

export const FINANCE_CUSTOMER_KEYS = [
  "accountId",
  "legalName",
  "email",
  "billingAddress",
  "stripeCustomerId",
  "entitlement",
  "graceUntil",
  "subscription",
  "paymentStatus",
  "card",
  "kycStatus",
  "invoices",
] as const;

export const ADMIN_ACCOUNT_KEYS = [
  "accountId",
  "legalName",
  "email",
  "entitlement",
  "kycStatus",
  "overrideState",
  "overrideExpiresAt",
] as const;

/** Admin screens must never receive routine financial detail fields. */
export const ADMIN_FORBIDDEN_KEYS = [
  "billingAddress",
  "amountDueCents",
  "amountPaidCents",
  "hostedInvoiceUrl",
  "card",
  "stripeCustomerId",
] as const;

export function topLevelKeys(value: unknown): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  return Object.keys(value).sort();
}

export function assertKeysAllowed(
  actual: readonly string[],
  allowed: readonly string[],
): string[] {
  const allow = new Set(allowed);
  return actual.filter((k) => !allow.has(k));
}

export function assertKeysAbsent(
  actual: readonly string[],
  forbidden: readonly string[],
): string[] {
  const forbid = new Set(forbidden);
  return actual.filter((k) => forbid.has(k));
}
