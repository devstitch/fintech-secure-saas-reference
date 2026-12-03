"use client";

import { useState, type MouseEvent } from "react";
import { ApiRequestError, apiJson } from "@/client/api";

type SubscribeButtonProps = {
  planId: string;
  label?: string;
  disabled?: boolean;
};

/**
 * Starts Stripe Checkout via our server (body = {planId} only). Card entry never happens here.
 */
export function SubscribeButton({
  planId,
  label = "Subscribe",
  disabled = false,
}: SubscribeButtonProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onClick(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (pending || disabled) return;
    setError(null);
    setPending(true);
    try {
      const body = { planId };
      const res = await apiJson<{ url: string }>("/api/billing/checkout-session", {
        method: "POST",
        json: body,
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      if (!res.url) {
        setError("Checkout is not available.");
        setPending(false);
        return;
      }
      window.location.assign(res.url);
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not start checkout.");
      setPending(false);
    }
  }

  return (
    <div data-testid="subscribe-button">
      <button
        type="button"
        className="inline-flex cursor-pointer items-center justify-center rounded-md border-0 bg-accent px-4 py-2.5 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-65"
        data-plan-id={planId}
        disabled={pending || disabled}
        aria-busy={pending || undefined}
        onClick={onClick}
      >
        {pending ? "Starting checkout…" : label}
      </button>
      {error ? (
        <p className="m-0 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
