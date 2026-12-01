import "server-only";

/**
 * Closed audit action catalogue — docs/fintech/08 §2. Adding an action means adding it here
 * AND to docs/fintech/08 in the same PR. FT-24 checks the suite produces exactly these.
 */
export const AUDIT_ACTIONS = [
  // Access & admin (platform)
  "login_success",
  "login_failure",
  "logout",
  "user_registered",
  "session_expired",
  "mfa_enrolled",
  "mfa_challenge_failed",
  "mfa_reset",
  "step_up_success",
  "role_changed",
  "user_deactivated",
  "admin_access",
  "access_review_exported",

  // Subscriptions
  "checkout_session_created",
  "checkout_completed",
  "billing_portal_opened",
  "subscription_created",
  "subscription_updated",
  "subscription_cancel_requested",
  "subscription_cancelled",
  "subscription_reactivated",
  "entitlement_changed",
  "entitlement_manual_override",

  // Payments
  "payment_succeeded",
  "payment_failed",
  "payment_action_required",
  "dispute_opened",

  // Refunds
  "refund_requested",
  "refund_approved",
  "refund_rejected",
  "refund_created",
  "refund_succeeded",
  "refund_failed",

  // Webhooks
  "webhook_signature_invalid",
  "webhook_dead_lettered",
  "webhook_replayed",
  "webhook_recovery_run",

  // Data access
  "customer_lookup",
  "financial_details_viewed",
  "reconciliation_exported",

  // KYC
  "kyc_submitted",
  "kyc_status_changed",
  "kyc_manual_review_decided",

  // Denials
  "access_denied",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const ACTOR_TYPES = ["user", "system", "stripe_webhook", "job"] as const;
export type ActorType = (typeof ACTOR_TYPES)[number];

export const AUDIT_RESULTS = ["success", "failure", "denied"] as const;
export type AuditResult = (typeof AUDIT_RESULTS)[number];

export function isAuditAction(value: string): value is AuditAction {
  return (AUDIT_ACTIONS as readonly string[]).includes(value);
}
