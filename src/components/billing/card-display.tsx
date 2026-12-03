import { formatExpMonthYear } from "@/lib/format-date";
import type { CustomerCardDisplay } from "@/shared/types/billing";

function brandLabel(brand: string): string {
  if (!brand) return "Card";
  return brand.charAt(0).toUpperCase() + brand.slice(1).toLowerCase();
}

/** Masked card display — brand / last4 / expiry only (FH4-T2). */
export function CardDisplay({ card }: { card: CustomerCardDisplay | null }) {
  if (!card) {
    return (
      <p className="m-0 text-landing-muted" data-testid="card-display" data-card="none">
        No payment method on file.
      </p>
    );
  }

  const text = `${brandLabel(card.brand)} •••• ${card.last4}, expires ${formatExpMonthYear(card.expMonth, card.expYear)}`;

  return (
    <p
      className="m-0 font-semibold text-landing-ink"
      data-testid="card-display"
      data-card-brand={card.brand}
      data-card-last4={card.last4}
    >
      {text}
    </p>
  );
}
