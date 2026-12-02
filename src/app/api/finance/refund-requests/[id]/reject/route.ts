import { IdParam, RefundRejectBody } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { rejectRefund } from "@/server/billing/refunds";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/finance/refund-requests/[id]/reject: reject a pending refund request (reason code; step-up; audited). */
export const POST = withApi(
  { action: "refund:approve", auth: ["FINANCE"], params: IdParam, body: RefundRejectBody, rateLimit: "default", route: "/api/finance/refund-requests/[id]/reject" },
  async ({ user, params, body, requestId, request }) => json(200, await rejectRefund(user!, params.id, body, { requestId, ip: clientIp(request) })),
);
