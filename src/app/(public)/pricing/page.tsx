import type { Metadata } from "next";
import { PricingPlans } from "@/components/billing/pricing-plans";
import { getOptionalSessionUser } from "@/server/auth/get-session-user";
import { getPricingPageData } from "@/server/queries/billing";
import { isAppRole } from "@/shared/roles";

export const metadata: Metadata = {
  title: "Pricing",
};

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const params = await searchParams;
  const [plans, user] = await Promise.all([getPricingPageData(), getOptionalSessionUser()]);

  const viewer =
    user && isAppRole(user.role)
      ? ({ kind: "signed-in", role: user.role } as const)
      : ({ kind: "anonymous" } as const);

  return (
    <PricingPlans
      plans={plans}
      viewer={viewer}
      checkoutCancelled={params.checkout === "cancelled"}
    />
  );
}
