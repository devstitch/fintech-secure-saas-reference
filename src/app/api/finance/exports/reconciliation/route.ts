import { ReconciliationReq } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { withApi } from "@/server/http/with-api";
import * as staff from "@/server/services/staff.service";

export const runtime = "nodejs";

/** POST /api/finance/exports/reconciliation: CSV of IDs, amounts, statuses, dates (step-up; audited). */
export const POST = withApi(
  { action: "export:reconciliation", auth: ["FINANCE"], body: ReconciliationReq, rateLimit: "default", route: "/api/finance/exports/reconciliation" },
  async ({ user, body, requestId, request }) =>
    new Response(await staff.reconciliationCsv(user!, body, { requestId, ip: clientIp(request) }), {
      status: 200,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="reconciliation-${body.from.slice(0, 10)}-${body.to.slice(0, 10)}.csv"`,
        "cache-control": "no-store",
      },
    }),
);
