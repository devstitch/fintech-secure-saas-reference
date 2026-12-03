import * as staff from "@/server/services/staff.service";
import { FinancePaymentsQuery } from "@/shared/schemas";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/finance/payments: payments/invoices list (filters, page size at most 100); audited (list). */
export const GET = withApi(
  { action: "invoice:list-amounts", auth: ["FINANCE"], query: FinancePaymentsQuery, rateLimit: "default", route: "/api/finance/payments" },
  async ({ user, query, requestId, request }) => json(200, { payments: await staff.listPayments(user!, query, { requestId, ip: clientIp(request) }) }),
);
