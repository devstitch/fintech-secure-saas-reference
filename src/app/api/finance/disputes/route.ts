import * as staff from "@/server/services/staff.service";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/finance/disputes: disputes list for Finance. */
export const GET = withApi(
  { action: "dispute:read", auth: ["FINANCE"], rateLimit: "default", route: "/api/finance/disputes" },
  async () => json(200, { disputes: await staff.listDisputes() }),
);
