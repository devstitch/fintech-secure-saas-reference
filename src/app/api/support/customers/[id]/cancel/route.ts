import { CancelReq, IdParam } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { loadAccountForStaff } from "@/server/policy";
import { requestCancelAtPeriodEnd } from "@/server/billing/cancellation";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/support/customers/[id]/cancel: cancel at period end on the customer's behalf (reason code; audited). */
export const POST = withApi(
  { action: "subscription:cancel-at-period-end", auth: ["SUPPORT", "FINANCE"], params: IdParam, body: CancelReq, rateLimit: "default", route: "/api/support/customers/[id]/cancel" },
  async ({ user, params, body, requestId, request }) => json(202, await requestCancelAtPeriodEnd(user!, (await loadAccountForStaff(user!, params.id, "subscription:cancel-at-period-end", { requestId, ip: clientIp(request) })).id, body, { requestId, ip: clientIp(request) })),
);
