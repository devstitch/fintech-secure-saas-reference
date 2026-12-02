import { IdParam } from "@/shared/schemas";
import { approveRefund } from "@/server/billing/refunds";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/finance/refund-requests/[id]/approve: approve + execute via Stripe (step-up; dual approval above threshold; idempotent). */
export const POST = withApi(
  { action: "refund:approve", auth: ["FINANCE"], params: IdParam, rateLimit: "default", route: "/api/finance/refund-requests/[id]/approve" },
  async ({ user, params, requestId, request }) => json(200, await approveRefund(user!, params.id, { requestId, ip: clientIp(request) })),
);
