import { clientIp } from "@/server/http/client-ip";
import { exportAccessReview } from "@/server/evidence/access-review";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** POST /api/admin/evidence/access-review: export users, roles and MFA status for the access review (ADMIN, step-up; audited). */
export const POST = withApi(
  { action: "access-review:export", auth: ["ADMIN"], rateLimit: "default", route: "/api/admin/evidence/access-review" },
  async ({ user, requestId, request }) => json(200, await exportAccessReview(user!, { requestId, ip: clientIp(request) })),
);
