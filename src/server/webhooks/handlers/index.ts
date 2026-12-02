import "server-only";

import type { Handler } from "./common";
import {
  handleCheckoutCompleted,
  handleDisputeCreated,
  handleInvoiceActionRequired,
  handleInvoicePaid,
  handleInvoicePaymentFailed,
} from "./billing";
import { handleKycCompleted } from "@/server/kyc/workflow";
import { handleChargeRefunded, handleRefundUpdated } from "./refunds";
import { handleSubscriptionEvent } from "./subscription";

export type { ClaimedEvent, Handler } from "./common";

/** Event type → handler. A type without a handler is marked IGNORED by the processor. */
export const HANDLERS: ReadonlyMap<string, Handler> = new Map<string, Handler>([
  ["customer.subscription.created", handleSubscriptionEvent],
  ["customer.subscription.updated", handleSubscriptionEvent],
  ["customer.subscription.deleted", handleSubscriptionEvent],
  ["checkout.session.completed", handleCheckoutCompleted],
  ["invoice.paid", handleInvoicePaid],
  ["invoice.payment_failed", handleInvoicePaymentFailed],
  ["invoice.payment_action_required", handleInvoiceActionRequired],
  ["charge.dispute.created", handleDisputeCreated],
  ["charge.refunded", handleChargeRefunded],
  ["refund.updated", handleRefundUpdated],
  ["kyc.verification.completed", handleKycCompleted],
]);
