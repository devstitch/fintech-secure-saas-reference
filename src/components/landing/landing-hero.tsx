import { EntitlementFlow } from "@/components/landing/entitlement-flow";
import {
  IconArrowForward,
  IconPerson,
  IconVerifiedUser,
} from "@/components/landing/icons";

const TRUST = [
  { title: "Zero card data", body: "No PAN, CVC, or expiry stored" },
  { title: "Synthetic only", body: "@example.test and test keys enforced" },
  { title: "Least-privilege RBAC", body: "Central can() and DTO masking" },
] as const;

export function LandingHero() {
  return (
    <section className="border-b border-landing-outline-variant bg-landing-bg py-[clamp(2rem,5vw,3rem)]">
      <div className="mx-auto grid w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)] gap-8 lg:grid-cols-2 lg:items-start">
        <div>
          <div className="mb-4 inline-flex items-center gap-2 rounded-full bg-landing-success-container px-3 py-1.5 text-sm font-semibold text-landing-on-success">
            <IconVerifiedUser size={15} />
            PCI-scope minimised · webhook-driven
          </div>

          <h1 className="m-0 max-w-xl font-landing text-3xl leading-tight font-bold text-landing-ink sm:text-4xl">
            Subscription billing governed by signed server state, never browser redirects.
          </h1>

          <p className="mt-4 max-w-xl text-base text-landing-muted">
            A Next.js App Router reference for B2B/B2C SaaS payments. Customers enter cards only
            on Stripe-hosted Checkout; entitlements update only after HMAC-verified webhook
            persistence.
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="#plans"
              className="inline-flex items-center gap-2 rounded-md bg-landing-primary px-4 py-3 text-sm font-semibold text-landing-on-primary no-underline hover:opacity-95"
            >
              <IconArrowForward size={18} />
              Explore test plans
            </a>
            <a
              href="/login"
              className="inline-flex items-center gap-2 rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-4 py-3 text-sm font-semibold text-landing-ink no-underline hover:bg-landing-surface-low"
            >
              <IconPerson size={18} />
              Sign in (@example.test)
            </a>
          </div>

          <div className="mt-8 grid gap-3 sm:grid-cols-3">
            {TRUST.map((item) => (
              <div
                key={item.title}
                className="rounded-md border border-landing-outline-variant bg-landing-surface-lowest p-3"
              >
                <span className="block text-sm font-semibold text-landing-ink">{item.title}</span>
                <span className="mt-1 block text-xs text-landing-muted">{item.body}</span>
              </div>
            ))}
          </div>
        </div>

        <EntitlementFlow />
      </div>
    </section>
  );
}
