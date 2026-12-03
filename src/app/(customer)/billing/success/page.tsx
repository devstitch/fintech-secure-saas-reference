import type { Metadata } from "next";
import { CheckoutSuccessClient } from "@/components/billing/checkout-success-client";

export const metadata: Metadata = {
  title: "Checkout",
};

/**
 * Success redirect from Stripe Checkout (FH3).
 * `session_id` is display-only — access comes only from polled server entitlement (P4, FT-13).
 */
export default async function BillingSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string }>;
}) {
  const params = await searchParams;
  const sessionId = typeof params.session_id === "string" ? params.session_id.trim() : "";
  const returningFromStripe = sessionId.length > 0;

  return <CheckoutSuccessClient returningFromStripe={returningFromStripe} />;
}
