import { cn } from "@/lib/cn";

function styleFor(entitlement: string): string {
  switch (entitlement) {
    case "PENDING_ACTIVATION":
      return "bg-sky-50 text-sky-900 border-sky-200";
    case "ACTIVE":
      return "bg-emerald-50 text-emerald-900 border-emerald-200";
    case "GRACE":
      return "bg-amber-50 text-amber-950 border-amber-300";
    case "SUSPENDED":
      return "bg-red-50 text-red-900 border-red-200";
    case "CANCELS_AT_PERIOD_END":
      return "bg-orange-50 text-orange-950 border-orange-200";
    case "CANCELLED":
      return "bg-zinc-100 text-zinc-700 border-zinc-300";
    default:
      return "bg-bg text-muted border-border";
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
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide",
        styleFor(entitlement),
      )}
      data-testid="entitlement-badge"
      data-entitlement={entitlement}
    >
      {labelFor(entitlement)}
    </span>
  );
}
