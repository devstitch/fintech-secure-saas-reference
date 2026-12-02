import "server-only";

import type { Handler } from "./common";
import { handleSubscriptionEvent } from "./subscription";

export type { ClaimedEvent, Handler } from "./common";

/** Event type → handler. A type without a handler is marked IGNORED by the processor. */
export const HANDLERS: ReadonlyMap<string, Handler> = new Map<string, Handler>([
  ["customer.subscription.created", handleSubscriptionEvent],
  ["customer.subscription.updated", handleSubscriptionEvent],
  ["customer.subscription.deleted", handleSubscriptionEvent],
]);
