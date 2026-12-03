import { CancelReq } from "@/shared/schemas";
import { cancelOwnSubscription } from "@/server/billing/cancellation";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/billing/cancel: own subscription, at period end (state changes on the webhook). */
export const POST = withApi(
  { action: "subscription:cancel-at-period-end", auth: ["CUSTOMER"], body: CancelReq, rateLimit: "default", route: "/api/billing/cancel" },
  async ({ user, body, requestId, request }) => json(202, await cancelOwnSubscription(user!, body, { requestId, ip: clientIp(request) })),
);
