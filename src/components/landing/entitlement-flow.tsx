import {
  IconDatabase,
  IconOpenInNew,
  IconVerified,
  IconWebhook,
} from "@/components/landing/icons";

const STEPS = [
  {
    icon: "open" as const,
    label: "1. Stripe Checkout",
    meta: "cs_test_…",
    metaTone: "neutral" as const,
    body: "Cards entered on Stripe. App never touches PAN/CVC.",
  },
  {
    icon: "verified" as const,
    label: "2. Signed webhook inbox",
    meta: "evt_…",
    metaTone: "teal" as const,
    body: "HMAC signature and idempotency checked before DB write.",
  },
  {
    icon: "database" as const,
    label: "3. Postgres entitlement state",
    meta: null,
    metaTone: "neutral" as const,
    body: "Stores Stripe IDs and masked brand/last4 (•••• 4242) only.",
  },
] as const;

function StepIcon({ kind }: { kind: (typeof STEPS)[number]["icon"] }) {
  if (kind === "open") {
    return <IconOpenInNew className="mt-0.5 shrink-0 text-landing-muted" size={18} />;
  }
  if (kind === "verified") {
    return <IconVerified className="mt-0.5 shrink-0 text-landing-secondary" size={18} />;
  }
  return <IconDatabase className="mt-0.5 shrink-0 text-landing-secondary" size={18} />;
}

export function EntitlementFlow() {
  return (
    <aside id="architecture">
      <article className="rounded-[10px] border border-landing-outline-variant bg-landing-surface-lowest p-5 shadow-sm">
        <header className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="m-0 font-landing text-lg font-semibold text-landing-ink">
              Entitlement verification flow
            </h2>
            <p className="m-0 mt-1 text-sm text-landing-muted">
              Success URL redirect never grants access
            </p>
          </div>
          <IconWebhook className="shrink-0 text-landing-secondary" size={20} />
        </header>

        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {STEPS.map((step) => (
            <li
              key={step.label}
              className="flex gap-3 rounded-md border border-landing-outline-variant bg-landing-surface-low p-3"
            >
              <StepIcon kind={step.icon} />
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-landing-ink">{step.label}</span>
                  {step.meta ? (
                    <span
                      className={
                        step.metaTone === "teal"
                          ? "font-mono text-xs text-landing-secondary"
                          : "font-mono text-xs text-landing-muted"
                      }
                    >
                      {step.meta}
                    </span>
                  ) : (
                    <span className="rounded bg-landing-success-container px-2 py-0.5 text-xs font-semibold text-landing-on-success">
                      Active
                    </span>
                  )}
                </div>
                <p className="m-0 text-sm text-landing-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </article>
    </aside>
  );
}
