import Link from "next/link";
import { IconShieldLock } from "@/components/landing/icons";

export function PublicHeader() {
  return (
    <header
      className="sticky top-0 z-20 border-b border-landing-outline-variant bg-landing-surface-lowest"
      data-testid="public-header"
    >
      <div className="mx-auto flex h-16 w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)] items-center justify-between gap-4">
        <Link
          className="inline-flex min-w-0 items-center gap-3 font-landing text-base font-semibold text-landing-ink no-underline hover:text-landing-ink"
          href="/"
        >
          <span
            className="grid size-8 shrink-0 place-items-center rounded-md bg-landing-primary text-landing-on-primary"
            aria-hidden="true"
          >
            <IconShieldLock size={18} />
          </span>
          <span className="truncate">FinTech Secure SaaS</span>
        </Link>

        <nav
          className="flex flex-wrap items-center gap-2 text-sm font-medium sm:gap-3"
          aria-label="Public"
        >
          <a
            className="hidden text-landing-muted no-underline hover:text-landing-ink sm:inline"
            href="/pricing"
          >
            Pricing
          </a>
          <a
            className="inline-flex items-center rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-3 py-2 text-sm font-semibold text-landing-ink no-underline hover:bg-landing-surface-low"
            href="/login"
          >
            Sign in
          </a>
          <a
            className="inline-flex items-center rounded-md bg-landing-primary px-3 py-2 text-sm font-semibold text-landing-on-primary no-underline hover:opacity-95"
            href="/register"
          >
            Register
          </a>
        </nav>
      </div>
    </header>
  );
}
