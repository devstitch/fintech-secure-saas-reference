export function LandingFooter() {
  return (
    <footer className="border-t border-landing-outline-variant bg-landing-surface-lowest">
      <div className="mx-auto flex w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)] flex-col gap-2 py-6 text-sm text-landing-muted sm:flex-row sm:items-center sm:justify-between">
        <span>
          FinTech Secure SaaS · Learning reference only (not a certified production system)
        </span>
        <span className="font-mono text-xs">
          PCI-DSS scope: SAQ-A pattern · Synthetic data (@example.test)
        </span>
      </div>
    </footer>
  );
}
