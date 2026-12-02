import { getOwnSubscription } from "@/server/billing/customer-billing";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/billing/subscription: own entitlement, plan, status, card display (customer DTO). The UI polls this after Checkout. */
export const GET = withApi(
  { action: "subscription:read", auth: ["CUSTOMER"], rateLimit: "default", route: "/api/billing/subscription" },
  async ({ user, requestId, request }) => json(200, await getOwnSubscription(user!, { requestId, ip: clientIp(request) })),
);
