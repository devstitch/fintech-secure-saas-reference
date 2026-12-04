import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Checkout cancelled",
};

/** Neutral cancel return from Stripe Checkout (FH3). No access changes. */
export default function BillingCancelPage() {
  return (
    <section
      className="rounded-md border border-border bg-surface px-6 py-5"
      data-testid="checkout-cancel"
    >
      <h1 className="font-display text-2xl font-semibold">Checkout cancelled</h1>
      <p className="m-0 text-muted">
        No payment was taken. You can return to pricing whenever you are ready.
      </p>
      <p className="mt-4">
        <a className="font-semibold text-focus" href="/pricing">
          Back to pricing
        </a>
      </p>
    </section>
  );
}
