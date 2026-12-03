import "server-only";

import { headers } from "next/headers";
import { getSessionUser, requireRole } from "@/server/auth/get-session-user";
import { getOwnKycStatus, listManualReviews } from "@/server/kyc/workflow";

function requestMeta(requestId: string) {
  return { requestId, ip: null as string | null };
}

export async function getCustomerKycPageData() {
  const user = await getSessionUser();
  requireRole(user, ["CUSTOMER"]);
  const hdrs = await headers();
  const requestId = hdrs.get("x-request-id") ?? crypto.randomUUID();
  return getOwnKycStatus(user, requestMeta(requestId));
}

export async function getAdminKycReviewsPageData() {
  const user = await getSessionUser();
  requireRole(user, ["ADMIN"]);
  return { reviews: await listManualReviews() };
}
