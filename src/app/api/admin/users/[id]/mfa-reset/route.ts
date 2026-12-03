import { IdParam } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as adminUsers from "@/server/services/admin-users.service";

export const runtime = "nodejs";

/** POST /api/admin/users/[id]/mfa-reset — ADMIN, step-up, never yourself; sessions dropped. */
export const POST = withApi(
  { action: "user:manage", params: IdParam, rateLimit: "default", route: "/api/admin/users/[id]/mfa-reset" },
  async ({ user, params, requestId, request }) => {
    await adminUsers.adminResetMfa(user!, params.id, { requestId, ip: clientIp(request) });
    return json(200, { ok: true });
  },
);
