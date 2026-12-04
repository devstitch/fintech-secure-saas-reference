import {
  IconArrowForward,
  IconScience,
  IconShieldLock,
} from "@/components/landing/icons";

export function LandingHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-landing-outline-variant bg-landing-surface-lowest">
      <div className="mx-auto flex h-16 w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)] items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className="grid size-8 shrink-0 place-items-center rounded-md bg-landing-primary text-landing-on-primary"
            aria-hidden="true"
          >
            <IconShieldLock size={18} />
          </div>
          <span className="truncate font-landing text-base font-semibold text-landing-ink">
            FinTech Secure SaaS
          </span>
          <span
            className="hidden items-center gap-1 rounded-md bg-landing-warning-container px-2 py-1 text-xs font-semibold text-landing-on-warning sm:inline-flex"
            role="status"
          >
            <IconScience size={13} />
            Stripe test mode
          </span>
        </div>

        <nav aria-label="Primary" className="hidden items-center gap-5 text-sm font-medium text-landing-muted md:flex">
          <a className="no-underline hover:text-landing-ink" href="#plans">
            Plans
          </a>
          <a className="no-underline hover:text-landing-ink" href="#architecture">
            Webhook flow
          </a>
          <a className="no-underline hover:text-landing-ink" href="#roles">
            RBAC controls
          </a>
        </nav>

        <div className="flex items-center gap-2">
          <a
            href="/login"
            className="inline-flex items-center rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-3 py-2 text-sm font-semibold text-landing-ink no-underline hover:bg-landing-surface-low"
          >
            Sign in
          </a>
          <a
            href="#plans"
            className="hidden items-center gap-1.5 rounded-md bg-landing-primary px-3 py-2 text-sm font-semibold text-landing-on-primary no-underline hover:opacity-95 sm:inline-flex"
          >
            <IconArrowForward size={16} />
            Pick a plan
          </a>
        </div>
      </div>
    </header>
  );
}
