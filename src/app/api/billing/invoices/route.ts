import { getOwnInvoices } from "@/server/billing/customer-billing";
import { clientIp } from "@/server/http/client-ip";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/billing/invoices: own invoices only (customer DTO). */
export const GET = withApi(
  { action: "invoice:list-amounts", auth: ["CUSTOMER"], rateLimit: "default", route: "/api/billing/invoices" },
  async ({ user, requestId, request }) => json(200, { invoices: await getOwnInvoices(user!, { requestId, ip: clientIp(request) }) }),
);
