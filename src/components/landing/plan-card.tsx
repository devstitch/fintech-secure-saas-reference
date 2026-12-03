import { IconCheck } from "@/components/landing/icons";
import { cn } from "@/lib/cn";
import { formatCents } from "@/lib/money";

export type LandingPlan = {
  id: string;
  code: string;
  name: string;
  features: string[];
  amountCents: number;
  currency: string;
  interval: string;
  available: boolean;
};

const PLAN_BLURB: Record<string, string> = {
  starter: "Individual and B2C sandbox",
  pro: "B2B teams with RBAC and audit trail",
};

type PlanCardProps = {
  plan: LandingPlan;
  featured?: boolean;
};

export function PlanCard({ plan, featured = false }: PlanCardProps) {
  const blurb = PLAN_BLURB[plan.code] ?? "Subscription plan";
  const href = plan.available ? "/pricing" : "/register";
  const cta = plan.available
    ? featured
      ? "Continue to Stripe Checkout"
      : "Continue to checkout"
    : "Sign in to subscribe";

  return (
    <article
      className={cn(
        "flex flex-col gap-4 rounded-[10px] border bg-landing-surface-lowest p-5",
        featured
          ? "border-landing-primary shadow-sm"
          : "border-landing-outline-variant",
      )}
    >
      <div className="flex flex-1 flex-col gap-4">
        <header className="flex items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="m-0 font-landing text-lg font-semibold text-landing-ink">
                {plan.name}
              </h3>
              {featured ? (
                <span className="rounded bg-landing-primary-container px-2 py-0.5 text-xs font-semibold text-landing-on-primary-container">
                  Recommended
                </span>
              ) : null}
            </div>
            <p className="m-0 mt-1 text-sm text-landing-muted">{blurb}</p>
          </div>
          <span className="rounded bg-landing-surface-mid px-2 py-0.5 font-mono text-xs text-landing-muted">
            {plan.code}
          </span>
        </header>

        <p className="m-0 font-landing text-3xl font-bold text-landing-ink">
          {formatCents(plan.amountCents, plan.currency)}
          <span className="text-base font-medium text-landing-muted"> / {plan.interval}</span>
        </p>

        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {plan.features.map((feature) => (
            <li key={feature} className="flex items-start gap-2 text-sm text-landing-muted">
              <IconCheck className="mt-0.5 shrink-0 text-landing-secondary" size={16} />
              <span>{feature}</span>
            </li>
          ))}
        </ul>
      </div>

      <footer>
        <a
          href={href}
          className={cn(
            "inline-flex w-full items-center justify-center rounded-md px-4 py-2.5 text-sm font-semibold no-underline",
            featured
              ? "bg-landing-primary text-landing-on-primary hover:opacity-95"
              : "border border-landing-outline-variant bg-landing-surface-lowest text-landing-ink hover:bg-landing-surface-low",
          )}
        >
          {cta}
        </a>
      </footer>
    </article>
  );
}
