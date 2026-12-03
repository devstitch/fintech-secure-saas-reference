import { openOwnBillingPortal } from "@/server/billing/customer-billing";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/billing/portal-session: Stripe Customer Portal for the caller own customer only. */
export const POST = withApi(
  { action: "billing:portal", rateLimit: "default", route: "/api/billing/portal-session" },
  async ({ user, requestId, request }) => json(200, await openOwnBillingPortal(user!, { requestId, ip: clientIp(request) })),
);
