"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";

type NeutralStatus = "not_started" | "pending" | "verified" | "needs_more_information";

const COPY: Record<NeutralStatus, { title: string; body: string }> = {
  not_started: {
    title: "Verify your identity",
    body: "Identity checks run on our provider’s hosted page. We never ask for documents on this site.",
  },
  pending: {
    title: "Pending",
    body: "We’re waiting for the identity check to finish. You can leave this page and come back later.",
  },
  verified: {
    title: "Verified",
    body: "Your identity check is complete.",
  },
  needs_more_information: {
    title: "Needs more information",
    body: "Unable to verify — contact support if you need help. We won’t show detailed screening reasons here.",
  },
};

export function CustomerKycCard({ initialStatus }: { initialStatus: NeutralStatus }) {
  const [status, setStatus] = useState<NeutralStatus>(initialStatus);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const res = await apiJson<{ status: NeutralStatus; hostedUrl: string | null }>(
        "/api/kyc/start",
        { method: "POST" },
      );
      setStatus(res.status);
      if (res.hostedUrl) {
        window.location.assign(res.hostedUrl);
        return;
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.message : "Could not start verification.");
    } finally {
      setPending(false);
    }
  }

  let copy = COPY.not_started;
  switch (status) {
    case "pending":
      copy = COPY.pending;
      break;
    case "verified":
      copy = COPY.verified;
      break;
    case "needs_more_information":
      copy = COPY.needs_more_information;
      break;
    default:
      copy = COPY.not_started;
  }

  return (
    <section
      className="grid gap-3 rounded-md border border-border bg-surface px-5 py-4"
      data-testid="customer-kyc-card"
      data-kyc-status={status}
    >
      <h1 className="m-0 font-display text-2xl font-semibold">{copy.title}</h1>
      <p className="m-0 text-muted">{copy.body}</p>
      {error ? (
        <p className="m-0 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {status === "not_started" || status === "needs_more_information" ? (
        <button
          type="button"
          className="inline-flex w-fit cursor-pointer items-center rounded-md border-0 bg-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-65"
          disabled={pending}
          data-testid="kyc-start"
          onClick={() => void start()}
        >
          {pending ? "Starting…" : "Verify your identity"}
        </button>
      ) : null}
    </section>
  );
}
