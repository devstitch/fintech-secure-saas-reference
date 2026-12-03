const ROLES = [
  {
    name: "SUPPORT",
    body: "Limited customer lookup and entitlement status. Financial amounts and refund controls omitted.",
  },
  {
    name: "FINANCE",
    body: "Payments, refunds, and dispute evidence. Every action writes an immutable audit trail entry.",
  },
  {
    name: "ADMIN",
    body: "User roles, webhook inbox inspection, manual overrides, and SOC 2-style audit review.",
  },
] as const;

export function RolesStrip() {
  return (
    <section id="roles" className="bg-landing-bg py-[clamp(2rem,5vw,3rem)]">
      <div className="mx-auto w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)]">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <h2 className="m-0 font-landing text-2xl font-semibold text-landing-ink">
            Least-privilege staff roles and field masking
          </h2>
          <span className="text-sm text-landing-muted">
            Enforced by central <span className="font-mono">can()</span> policy
          </span>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {ROLES.map((role) => (
            <div
              key={role.name}
              className="rounded-[10px] border border-landing-outline-variant bg-landing-surface-lowest p-4"
            >
              <span className="font-mono text-xs font-semibold tracking-wide text-landing-secondary">
                {role.name}
              </span>
              <p className="m-0 mt-2 text-sm text-landing-muted">{role.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
