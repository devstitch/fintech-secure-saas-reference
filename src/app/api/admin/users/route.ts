import { Pagination } from "@/shared/schemas";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import * as adminUsers from "@/server/services/admin-users.service";

export const runtime = "nodejs";

/**
 * GET /api/admin/users — users, roles, MFA status (docs/fintech/14). ADMIN only. Viewing needs no
 * step-up; changing a user (PATCH, mfa-reset: action user:manage) does.
 */
export const GET = withApi(
  { auth: ["ADMIN"], query: Pagination, rateLimit: "default", route: "/api/admin/users" },
  async ({ query }) => json(200, { users: await adminUsers.listUsers(query.page, query.size) }),
);
