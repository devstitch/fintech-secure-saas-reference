import { reactivateOwnSubscription } from "@/server/billing/cancellation";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/billing/reactivate: undo a pending cancellation of the caller's own subscription. */
export const POST = withApi(
  { action: "subscription:reactivate", rateLimit: "default", route: "/api/billing/reactivate" },
  async ({ user, requestId, request }) => json(202, await reactivateOwnSubscription(user!, { requestId, ip: clientIp(request) })),
);
