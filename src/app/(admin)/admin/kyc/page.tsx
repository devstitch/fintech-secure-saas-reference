import type { Metadata } from "next";
import { KycReviewQueue } from "@/components/kyc/kyc-review-queue";
import { getAdminKycReviewsPageData } from "@/server/queries/kyc";

export const metadata: Metadata = {
  title: "KYC reviews",
};

export default async function AdminKycPage() {
  const { reviews } = await getAdminKycReviewsPageData();
  return <KycReviewQueue initialReviews={reviews} />;
}
