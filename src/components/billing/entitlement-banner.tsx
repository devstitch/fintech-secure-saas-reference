import { PortalButton } from "@/components/billing/portal-button";
import { ReactivateButton } from "@/components/billing/reactivate-button";
import { formatDisplayDate } from "@/lib/format-date";
import { cn } from "@/lib/cn";

/** Only the fields this banner renders — never the whole billing DTO (FH11). */
export type EntitlementBannerProps = {
  entitlement: string;
  graceUntil: string | null;
  periodEnd: string | null;
  paymentFailure: string | null;
  onReactivated?: () => void;
};

export function EntitlementBanner({
  entitlement,
  graceUntil,
  periodEnd,
  paymentFailure,
  onReactivated,
}: EntitlementBannerProps) {
  if (entitlement === "GRACE") {
    return (
      <div
        className={cn(
          "rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950",
        )}
        data-testid="entitlement-banner"
        data-banner="GRACE"
        role="status"
      >
        <p className="m-0 font-semibold">
          Your last payment failed. Update your payment method by{" "}
          {formatDisplayDate(graceUntil)} to keep access.
        </p>
        {paymentFailure ? <p className="mt-1 mb-0 text-sm">{paymentFailure}</p> : null}
        <div className="mt-3">
          <PortalButton />
        </div>
      </div>
    );
  }

  if (entitlement === "SUSPENDED") {
    return (
      <div
        className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-red-900"
        data-testid="entitlement-banner"
        data-banner="SUSPENDED"
        role="status"
      >
        <p className="m-0 font-semibold">
          Your subscription is suspended because payment could not be collected. Update your
          payment method to restore access.
        </p>
        {paymentFailure ? <p className="mt-1 mb-0 text-sm">{paymentFailure}</p> : null}
        <div className="mt-3">
          <PortalButton />
        </div>
      </div>
    );
  }

  if (entitlement === "CANCELS_AT_PERIOD_END") {
    return (
      <div
        className="rounded-md border border-orange-200 bg-orange-50 px-4 py-3 text-orange-950"
        data-testid="entitlement-banner"
        data-banner="CANCELS_AT_PERIOD_END"
        role="status"
      >
        <p className="m-0 font-semibold">Access until {formatDisplayDate(periodEnd)}.</p>
        <p className="mt-1 mb-0 text-sm">
          Your plan stays available until the end of the current period. You can reactivate before
          then.
        </p>
        <div className="mt-3">
          <ReactivateButton onDone={onReactivated} />
        </div>
      </div>
    );
  }

  if (entitlement === "PENDING_ACTIVATION") {
    return (
      <div
        className="rounded-md border border-sky-200 bg-sky-50 px-4 py-3 text-sky-950"
        data-testid="entitlement-banner"
        data-banner="PENDING_ACTIVATION"
        role="status"
      >
        <p className="m-0 font-semibold">Activating your plan…</p>
        <p className="mt-1 mb-0 text-sm">
          Payment may still be processing (for example a bank transfer). Access unlocks when the
          server confirms it.
        </p>
      </div>
    );
  }

  if (entitlement === "CANCELLED") {
    return (
      <div
        className="rounded-md border border-zinc-300 bg-zinc-100 px-4 py-3 text-zinc-800"
        data-testid="entitlement-banner"
        data-banner="CANCELLED"
        role="status"
      >
        <p className="m-0 font-semibold">Your subscription has ended.</p>
        <p className="mt-1 mb-0 text-sm">
          <a className="font-semibold text-focus" href="/pricing">
            View plans
          </a>{" "}
          to subscribe again.
        </p>
      </div>
    );
  }

  if (entitlement === "NONE") {
    return (
      <div
        className="rounded-md border border-border bg-bg px-4 py-3 text-ink"
        data-testid="entitlement-banner"
        data-banner="NONE"
        role="status"
      >
        <p className="m-0 font-semibold">You do not have an active plan.</p>
        <p className="mt-1 mb-0 text-sm">
          <a className="font-semibold text-focus" href="/pricing">
            Choose a plan
          </a>{" "}
          to get started.
        </p>
      </div>
    );
  }

  // ACTIVE — no banner
  return null;
}
