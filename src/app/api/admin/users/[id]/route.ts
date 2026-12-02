import { IdParam, UpdateUser } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as adminUsers from "@/server/services/admin-users.service";

export const runtime = "nodejs";

/** PATCH /api/admin/users/[id] — role change / deactivation (step-up via action; not self). */
export const PATCH = withApi(
  { action: "user:manage", params: IdParam, body: UpdateUser, rateLimit: "default", route: "/api/admin/users/[id]" },
  async ({ user, params, body, requestId, request }) =>
    json(200, await adminUsers.updateUser(user!, params.id, body, { requestId, ip: clientIp(request) })),
);
