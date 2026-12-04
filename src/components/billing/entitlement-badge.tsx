import { cn } from "@/lib/cn";

function styleFor(entitlement: string): string {
  switch (entitlement) {
    case "PENDING_ACTIVATION":
      return "bg-landing-primary-container text-landing-on-primary-container";
    case "ACTIVE":
      return "bg-landing-success-container text-landing-on-success";
    case "GRACE":
      return "bg-landing-warning-container text-landing-on-warning";
    case "SUSPENDED":
      return "bg-red-50 text-red-900";
    case "CANCELS_AT_PERIOD_END":
      return "bg-orange-50 text-orange-950";
    case "CANCELLED":
      return "bg-landing-surface-mid text-landing-muted";
    default:
      return "bg-landing-surface-mid text-landing-muted";
  }
}

function labelFor(entitlement: string): string {
  switch (entitlement) {
    case "NONE":
      return "No plan";
    case "PENDING_ACTIVATION":
      return "Activating";
    case "ACTIVE":
      return "Active";
    case "GRACE":
      return "Payment failed";
    case "SUSPENDED":
      return "Suspended";
    case "CANCELS_AT_PERIOD_END":
      return "Cancels at period end";
    case "CANCELLED":
      return "Cancelled";
    default:
      return entitlement;
  }
}

export function EntitlementBadge({ entitlement }: { entitlement: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1.5 text-sm font-semibold tracking-wide",
        styleFor(entitlement),
      )}
      data-testid="entitlement-badge"
      data-entitlement={entitlement}
    >
      {labelFor(entitlement)}
    </span>
  );
}
