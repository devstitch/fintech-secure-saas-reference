import { PlanCard, type LandingPlan } from "@/components/landing/plan-card";

type PlansSectionProps = {
  plans: LandingPlan[];
};

export function PlansSection({ plans }: PlansSectionProps) {
  const currency = plans[0]?.currency?.toUpperCase() ?? "USD";

  return (
    <section
      id="plans"
      className="border-b border-landing-outline-variant bg-landing-surface-low py-[clamp(2rem,5vw,3rem)]"
    >
      <div className="mx-auto w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)]">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="m-0 font-landing text-2xl font-semibold text-landing-ink">
              Subscription plans (test mode)
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-landing-muted">
              Select a plan on the pricing page to start Stripe-hosted Checkout. Live Stripe keys
              are refused outside production.
            </p>
          </div>
          <span className="font-mono text-xs text-landing-muted">
            currency: {currency} · mode: subscription
          </span>
        </div>

        {plans.length === 0 ? (
          <p className="text-sm text-landing-muted">
            No plans loaded yet. Run database seed locally, then refresh this page.
          </p>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {plans.map((plan) => (
              <PlanCard key={plan.id} plan={plan} featured={plan.code === "pro"} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
