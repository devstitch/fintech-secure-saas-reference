import type { Metadata } from "next";
import { connection } from "next/server";
import { LandingPage } from "@/components/landing/landing-page";
import { getPricingPageData } from "@/server/queries/billing";

export const metadata: Metadata = {
  title: "FinTech Secure SaaS",
  description: "Subscription billing governed by signed server state. Stripe test mode only.",
};

export default async function HomePage() {
  // FJ2: do not touch Prisma/env during `next build` (no secrets at build time).
  await connection();
  const plans = await getPricingPageData();
  return <LandingPage plans={plans} />;
}
