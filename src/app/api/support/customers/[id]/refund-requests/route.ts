import { IdParam, RefundRequestBody } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { createRefundRequest } from "@/server/billing/refunds";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/support/customers/[id]/refund-requests: create a pending refund request (reason code; amount at most refundable; audited). */
export const POST = withApi(
  { action: "refund:request", auth: ["SUPPORT", "FINANCE"], params: IdParam, body: RefundRequestBody, rateLimit: "default", route: "/api/support/customers/[id]/refund-requests" },
  async ({ user, params, body, requestId, request }) => json(201, await createRefundRequest(user!, params.id, body, { requestId, ip: clientIp(request) })),
);
