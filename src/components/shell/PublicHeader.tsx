import Link from "next/link";

export function PublicHeader() {
  return (
    <header
      className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 border-b border-border bg-surface px-[clamp(1rem,3vw,2.5rem)] py-3.5"
      data-testid="public-header"
    >
      <Link
        className="font-display text-lg font-semibold text-ink no-underline hover:text-ink"
        href="/"
      >
        FinTech Secure SaaS
      </Link>
      <nav className="flex flex-wrap gap-x-4 gap-y-3" aria-label="Public">
        <a href="/pricing">Pricing</a>
        <a href="/login">Sign in</a>
        <a href="/register">Register</a>
      </nav>
    </header>
  );
}
