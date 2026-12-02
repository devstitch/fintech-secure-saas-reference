import { json } from "@/server/http/json";
import { listManualReviews } from "@/server/kyc/workflow";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/admin/kyc/reviews: manual KYC review queue (ADMIN). */
export const GET = withApi(
  { action: "kyc:review", auth: ["ADMIN"], rateLimit: "default", route: "/api/admin/kyc/reviews" },
  async () => json(200, { reviews: await listManualReviews() }),
);
