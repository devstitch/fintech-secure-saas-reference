import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin",
};

export default function AdminHomePage() {
  return (
    <section className="grid gap-4" data-testid="admin-home">
      <header>
        <h1 className="m-0 font-display text-2xl font-semibold">Admin</h1>
        <p className="mt-1 mb-0 text-muted">
          Operational tools only — no card data, invoice amounts, or billing addresses.
        </p>
      </header>
      <ul className="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
        <li>
          <a className="block rounded-md border border-border bg-surface px-4 py-3 font-semibold text-focus" href="/admin/users">
            Users
          </a>
        </li>
        <li>
          <a className="block rounded-md border border-border bg-surface px-4 py-3 font-semibold text-focus" href="/admin/access-review">
            Access review
          </a>
        </li>
        <li>
          <a className="block rounded-md border border-border bg-surface px-4 py-3 font-semibold text-focus" href="/admin/webhooks">
            Webhooks
          </a>
        </li>
        <li>
          <a className="block rounded-md border border-border bg-surface px-4 py-3 font-semibold text-focus" href="/admin/audit">
            Audit
          </a>
        </li>
        <li>
          <a className="block rounded-md border border-border bg-surface px-4 py-3 font-semibold text-focus" href="/admin/kyc">
            KYC reviews
          </a>
        </li>
      </ul>
    </section>
  );
}
