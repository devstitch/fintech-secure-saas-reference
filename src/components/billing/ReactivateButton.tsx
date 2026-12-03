"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";

export function ReactivateButton({ onDone }: { onDone?: () => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  async function onClick() {
    if (pending) return;
    setError(null);
    setPending(true);
    try {
      await apiJson<{ status: string }>("/api/billing/reactivate", { method: "POST" });
      setOk(true);
      onDone?.();
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not reactivate.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div data-testid="reactivate-button">
      <button
        type="button"
        className="inline-flex cursor-pointer items-center rounded-md border-0 bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-65"
        disabled={pending || ok}
        onClick={onClick}
      >
        {ok ? "Reactivation requested" : pending ? "Reactivating…" : "Reactivate"}
      </button>
      {error ? (
        <p className="m-0 mt-2 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
