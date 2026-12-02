import { json } from "@/server/http/json";
import { listRefundQueue } from "@/server/billing/refunds";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/finance/refund-requests: refund queue for Finance (viewing needs no step-up; approving does). */
export const GET = withApi(
  { auth: ["FINANCE"], rateLimit: "default", route: "/api/finance/refund-requests" },
  async () => json(200, { requests: await listRefundQueue() }),
);
