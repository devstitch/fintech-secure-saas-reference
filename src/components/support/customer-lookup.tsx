"use client";

import { useState, type FormEvent } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import type { SupportLookupRow } from "@/shared/types/support";
import { legalNameOrPlaceholder } from "@/lib/legal-name";

type SearchMode = "email" | "accountId";

/**
 * Customer lookup — POST body only. Never puts search terms in the URL, history, or console (FH5-T2).
 */
export function CustomerLookup() {
  const [mode, setMode] = useState<SearchMode>("email");
  const [query, setQuery] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<SupportLookupRow[] | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setError("Enter an email or account ID.");
      return;
    }

    setError(null);
    setPending(true);
    try {
      const body =
        mode === "email" ? { email: trimmed.toLowerCase() } : { accountId: trimmed };
      const res = await apiJson<{ results: SupportLookupRow[] }>(
        "/api/support/customers/search",
        { method: "POST", json: body },
      );
      setResults(res.results);
    } catch (err) {
      setResults(null);
      setError(err instanceof ApiRequestError ? err.message : "Lookup failed.");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="grid gap-5" data-testid="customer-lookup">
      <header>
        <h1 className="m-0 font-display text-2xl font-semibold">Customer lookup</h1>
        <p className="mt-1 mb-0 text-muted">Search by email or account ID. Terms stay in the form only.</p>
      </header>

      <form
        className="grid gap-3 rounded-md border border-border bg-surface px-5 py-4"
        onSubmit={onSubmit}
        data-testid="lookup-form"
      >
        <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0">
          <legend className="sr-only">Search by</legend>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="radio"
              name="lookup-mode"
              checked={mode === "email"}
              onChange={() => setMode("email")}
            />
            Email
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input
              type="radio"
              name="lookup-mode"
              checked={mode === "accountId"}
              onChange={() => setMode("accountId")}
            />
            Account ID
          </label>
        </fieldset>

        <label className="grid gap-1.5 text-sm font-semibold">
          {mode === "email" ? "Email" : "Account ID"}
          <input
            className="rounded-md border border-border bg-white px-2.5 py-2 text-ink"
            type={mode === "email" ? "email" : "text"}
            name="lookup-query"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="lookup-query"
          />
        </label>

        {error ? (
          <p className="m-0 text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          className="inline-flex w-fit cursor-pointer items-center rounded-md border-0 bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-65"
          disabled={pending}
          data-testid="lookup-submit"
        >
          {pending ? "Searching…" : "Search"}
        </button>
      </form>

      {results ? (
        <div data-testid="lookup-results">
          {results.length === 0 ? (
            <p className="m-0 text-muted">No matching accounts.</p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0">
              {results.map((row) => (
                <li
                  key={row.accountId}
                  className="rounded-md border border-border bg-surface px-4 py-3"
                  data-testid="lookup-result-row"
                >
                  <a
                    className="font-semibold text-focus no-underline hover:underline"
                    href={`/support/customers/${row.accountId}`}
                  >
                    {legalNameOrPlaceholder(row.legalName)}
                  </a>
                  <p className="m-0 mt-1 text-sm text-muted">
                    {row.maskedEmail} · {row.entitlement}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
