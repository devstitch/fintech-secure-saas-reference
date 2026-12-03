"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";

export function PortalButton({ label = "Update payment method" }: { label?: string }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick() {
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      const res = await apiJson<{ url: string }>("/api/billing/portal-session", {
        method: "POST",
      });
      window.location.assign(res.url);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not open billing portal.");
      setPending(false);
    }
  }

  return (
    <div data-testid="portal-button">
      <button
        type="button"
        className="inline-flex cursor-pointer items-center gap-2 rounded-md border-0 bg-landing-primary px-4 py-3 text-sm font-semibold text-landing-on-primary hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-65"
        disabled={pending}
        onClick={onClick}
      >
        {pending ? "Opening…" : label}
      </button>
      {error ? (
        <p className="m-0 mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
