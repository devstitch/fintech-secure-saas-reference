import { clientIp } from "@/server/http/client-ip";
import { getOwnKycStatus } from "@/server/kyc/workflow";
import { json } from "@/server/http/json";
import { withApi } from "@/server/http/with-api";

export const runtime = "nodejs";

/** GET /api/kyc/status: own KYC status, neutral wording only (never reason codes). */
export const GET = withApi(
  { action: "kyc:read-status", auth: ["CUSTOMER"], rateLimit: "default", route: "/api/kyc/status" },
  async ({ user, requestId, request }) => json(200, await getOwnKycStatus(user!, { requestId, ip: clientIp(request) })),
);
