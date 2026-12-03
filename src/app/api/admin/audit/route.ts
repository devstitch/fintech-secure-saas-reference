import * as ops from "@/server/services/ops.service";
import { AuditQuery } from "@/shared/schemas";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/admin/audit: audit explorer (ADMIN all; FINANCE financial actions only). */
export const GET = withApi(
  { action: "audit:read", auth: ["ADMIN", "FINANCE"], query: AuditQuery, rateLimit: "default", route: "/api/admin/audit" },
  async ({ user, query }) => json(200, { events: await ops.auditExplorer(user!, query) }),
);
