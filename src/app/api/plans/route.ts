import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";
import { listPublicPlans } from "@/server/billing/plans";

export const runtime = "nodejs";

/** GET /api/plans — public plan catalogue (docs/fintech/14). Prices from our DB. */
export const GET = withApi({ auth: false, route: "/api/plans" }, async () => json(200, { plans: await listPublicPlans() }));
