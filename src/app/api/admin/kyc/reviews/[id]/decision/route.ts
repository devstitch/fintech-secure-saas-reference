import { IdParam, KycDecision } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { decideManualReview } from "@/server/kyc/workflow";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/admin/kyc/reviews/[id]/decision: manual review decision with a reason code (ADMIN; audited). */
export const POST = withApi(
  { action: "kyc:review", auth: ["ADMIN"], params: IdParam, body: KycDecision, rateLimit: "default", route: "/api/admin/kyc/reviews/[id]/decision" },
  async ({ user, params, body, requestId, request }) => json(200, await decideManualReview(user!, params.id, body, { requestId, ip: clientIp(request) })),
);
