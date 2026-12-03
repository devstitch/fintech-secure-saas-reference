import "server-only";

import { write } from "@/server/audit/audit";
import { prisma } from "@/server/db/prisma";
import type { SessionUser } from "@/server/http/with-api";
import type { RequestMeta } from "@/server/policy";
import { accessReview } from "./exporters";

/** POST /api/admin/evidence/access-review (ADMIN, step-up via route action): export + audit. */
export async function exportAccessReview(user: SessionUser, meta: RequestMeta) {
  const review = await accessReview();
  await prisma.$transaction(async (tx) => {
    await write(tx, {
      actorId: user.id,
      actorRole: user.role,
      action: "access_review_exported",
      resourceType: "access_review",
      result: "success",
      metadata: { resultCount: review.staff.length },
      ip: meta.ip ?? null,
      requestId: meta.requestId,
    });
  });
  return review;
}
