"use client";

import { useEffect, useRef, useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";

export type SubscriptionPollResponse = {
  entitlement: string;
};

export const CHECKOUT_POLL_INTERVAL_MS = 2_000;
export const CHECKOUT_POLL_MAX_MS = 60_000;

type Phase = "activating" | "active" | "pending" | "timeout" | "error";

type CheckoutSuccessClientProps = {
  /** Optional Checkout session id from the redirect — display only, never sent to our APIs. */
  returningFromStripe?: boolean;
  pollIntervalMs?: number;
  pollMaxMs?: number;
  /** Test seam: override fetch used for polling. */
  fetchSubscription?: () => Promise<SubscriptionPollResponse>;
};

async function defaultFetchSubscription(): Promise<SubscriptionPollResponse> {
  return apiJson<SubscriptionPollResponse>("/api/billing/subscription", { method: "GET" });
}

/**
 * Post-Checkout success UI (FH3 / FT-13).
 * Polls GET /api/billing/subscription only. Never grants access and never posts session_id.
 */
export function CheckoutSuccessClient({
  returningFromStripe = false,
  pollIntervalMs = CHECKOUT_POLL_INTERVAL_MS,
  pollMaxMs = CHECKOUT_POLL_MAX_MS,
  fetchSubscription = defaultFetchSubscription,
}: CheckoutSuccessClientProps) {
  const [phase, setPhase] = useState<Phase>("activating");
  const [error, setError] = useState<string | null>(null);
  const stopped = useRef(false);

  useEffect(() => {
    stopped.current = false;
    const startedAt = Date.now();
    let timeoutId: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      if (stopped.current) return;

      if (Date.now() - startedAt >= pollMaxMs) {
        setPhase("timeout");
        stopped.current = true;
        return;
      }

      try {
        const data = await fetchSubscription();
        if (stopped.current) return;

        if (data.entitlement === "ACTIVE") {
          setPhase("active");
          stopped.current = true;
          return;
        }

        if (data.entitlement === "PENDING_ACTIVATION") {
          setPhase("pending");
        } else {
          setPhase("activating");
        }
      } catch (err) {
        if (stopped.current) return;
        setError(err instanceof ApiRequestError ? err.message : "Could not check plan status.");
        setPhase("error");
        stopped.current = true;
        return;
      }

      if (!stopped.current) {
        timeoutId = setTimeout(() => {
          void tick();
        }, pollIntervalMs);
      }
    }

    void tick();

    return () => {
      stopped.current = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [fetchSubscription, pollIntervalMs, pollMaxMs]);

  return (
    <section
      className="rounded-md border border-border bg-surface px-6 py-5"
      data-testid="checkout-success"
      data-phase={phase}
    >
      <h1 className="font-display text-2xl font-semibold">Checkout</h1>
      {returningFromStripe ? (
        <p className="text-sm text-muted" data-testid="returning-from-stripe">
          Returning from Stripe.
        </p>
      ) : null}

      {phase === "activating" || phase === "pending" ? (
        <div data-testid="activating-state">
          <p className="text-ink">Payment received — activating your plan…</p>
          {phase === "pending" ? (
            <p className="text-muted" data-testid="pending-activation-copy">
              Your payment is still processing (for example a bank transfer). Access stays off
              until the server confirms activation.
            </p>
          ) : null}
        </div>
      ) : null}

      {phase === "active" ? (
        <div data-testid="paid-features">
          <p className="text-accent" data-testid="active-state">
            Your plan is active.
          </p>
          <p className="text-muted">You can manage billing from your account.</p>
          <a className="font-semibold text-focus" href="/billing">
            Go to billing
          </a>
        </div>
      ) : null}

      {phase === "timeout" ? (
        <div data-testid="timeout-state">
          <p className="text-ink">
            This is taking longer than usual — we&apos;ll email you when your plan is ready.
          </p>
          <a className="font-semibold text-focus" href="/billing">
            Back to billing
          </a>
        </div>
      ) : null}

      {phase === "error" ? (
        <div data-testid="error-state">
          <p className="m-0 text-sm text-danger" role="alert">
            {error ?? "Something went wrong."}
          </p>
          <a className="font-semibold text-focus" href="/billing">
            Back to billing
          </a>
        </div>
      ) : null}
    </section>
  );
}
