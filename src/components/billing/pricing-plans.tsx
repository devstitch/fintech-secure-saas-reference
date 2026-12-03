import { SubscribeButton } from "@/components/billing/subscribe-button";
import { formatCents } from "@/lib/money";
import type { AppRole } from "@/shared/roles";

export type PricingPlan = {
  id: string;
  code: string;
  name: string;
  features: string[];
  amountCents: number;
  currency: string;
  interval: string;
  available: boolean;
};

type PricingPlansProps = {
  plans: PricingPlan[];
  viewer: { kind: "anonymous" } | { kind: "signed-in"; role: AppRole };
  checkoutCancelled?: boolean;
};

export function PricingPlans({ plans, viewer, checkoutCancelled }: PricingPlansProps) {
  const canSubscribe = viewer.kind === "signed-in" && viewer.role === "CUSTOMER";
  const loginHref = "/login?next=%2Fpricing";
  const registerHref = "/register";

  return (
    <div
      className="mx-auto max-w-4xl px-[clamp(1rem,3vw,2.5rem)] py-8"
      data-testid="pricing-page"
    >
      <header>
        <h1 className="font-display text-3xl font-semibold">Pricing</h1>
        <p className="mt-0 max-w-xl text-muted">
          Subscribe with Stripe Checkout (test mode). Card details are entered only on Stripe.
        </p>
        {checkoutCancelled ? (
          <p className="m-0 text-sm text-danger" role="status">
            Checkout was cancelled. You can try again when ready.
          </p>
        ) : null}
        {viewer.kind === "anonymous" ? (
          <p className="text-muted">
            <a href={loginHref}>Sign in</a> or <a href={registerHref}>register</a> to subscribe,
            then you will return here.
          </p>
        ) : null}
        {viewer.kind === "signed-in" && viewer.role !== "CUSTOMER" ? (
          <p className="text-muted" role="status">
            Staff accounts use the staff consoles; subscription is for customers.
          </p>
        ) : null}
      </header>

      {plans.length === 0 ? (
        <p className="text-muted">No plans are available yet.</p>
      ) : (
        <ul className="mt-6 grid list-none grid-cols-[repeat(auto-fit,minmax(16rem,1fr))] gap-4 p-0">
          {plans.map((plan) => (
            <li
              key={plan.id}
              className="flex flex-col gap-3 rounded-md border border-border bg-surface p-5"
              data-plan-code={plan.code}
            >
              <h2 className="m-0 font-display text-xl font-semibold">{plan.name}</h2>
              <p className="m-0 font-display text-2xl font-semibold">
                {formatCents(plan.amountCents, plan.currency)}
                <span className="text-base font-medium text-muted"> / {plan.interval}</span>
              </p>
              <ul className="m-0 flex-1 list-disc pl-4 text-muted">
                {plan.features.map((feature) => (
                  <li key={feature}>{feature}</li>
                ))}
              </ul>
              {!plan.available ? (
                <p className="m-0 text-sm text-danger">Plan not available yet.</p>
              ) : canSubscribe ? (
                <SubscribeButton planId={plan.id} label="Subscribe" />
              ) : viewer.kind === "anonymous" ? (
                <a
                  className="inline-flex items-center justify-center rounded-md bg-focus px-4 py-2.5 font-semibold text-white no-underline hover:text-white"
                  href={loginHref}
                >
                  Sign in to subscribe
                </a>
              ) : (
                <button
                  type="button"
                  className="inline-flex cursor-not-allowed items-center justify-center rounded-md border-0 bg-accent px-4 py-2.5 font-semibold text-white opacity-65"
                  disabled
                >
                  Not available
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
