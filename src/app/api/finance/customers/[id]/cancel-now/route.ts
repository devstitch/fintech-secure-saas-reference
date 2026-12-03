import { CancelReq, IdParam } from "@/shared/schemas";
import { cancelNow } from "@/server/billing/cancellation";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { loadAccountForStaff } from "@/server/policy";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/finance/customers/[id]/cancel-now: immediate cancellation (step-up via action, reason code; audited). */
export const POST = withApi(
  { action: "subscription:cancel-now", auth: ["FINANCE"], params: IdParam, body: CancelReq, rateLimit: "default", route: "/api/finance/customers/[id]/cancel-now" },
  async ({ user, params, body, requestId, request }) => json(200, await cancelNow(user!, (await loadAccountForStaff(user!, params.id, "subscription:cancel-now", { requestId, ip: clientIp(request) })).id, body, { requestId, ip: clientIp(request) })),
);
