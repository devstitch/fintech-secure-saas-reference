import { withApi } from "@/server/http/with-api";
import { json } from "@/server/http/json";

export const runtime = "nodejs";

/** Public liveness probe (docs/fintech/14). Reveals nothing about configuration or data. */
export const GET = withApi({ auth: false, route: "/api/health" }, async () => {
  return json(200, { status: "ok" });
});
