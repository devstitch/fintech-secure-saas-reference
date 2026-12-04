"use client";

import { useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import {
  IconArrowForward,
  IconOpenInNew,
  IconShieldLock,
  IconVerified,
  IconVerifiedUser,
  IconWebhook,
} from "@/components/landing/icons";
import { cn } from "@/lib/cn";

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

const TRUST = [
  { title: "Provider-hosted", body: "Documents stay on the vendor page" },
  { title: "Webhook status", body: "Access never comes from a browser redirect" },
  { title: "Neutral copy", body: "No screening reasons shown to customers" },
] as const;

const FLOW = [
  {
    icon: "shield" as const,
    label: "1. Start here",
    meta: "POST /api/kyc/start",
    body: "We open a short-lived provider session. No document fields exist in this app.",
  },
  {
    icon: "open" as const,
    label: "2. Provider-hosted check",
    meta: "External page",
    body: "You complete identity steps on the vendor site, then return when finished.",
  },
  {
    icon: "webhook" as const,
    label: "3. Signed status update",
    meta: "Webhook",
    body: "Our server updates your status only after a verified provider event lands.",
  },
] as const;

function statusBadgeClass(status: NeutralStatus): string {
  switch (status) {
    case "verified":
      return "bg-landing-success-container text-landing-on-success";
    case "pending":
      return "bg-landing-warning-container text-landing-on-warning";
    case "needs_more_information":
      return "bg-landing-primary-container text-landing-on-primary-container";
    default:
      return "bg-landing-surface-mid text-landing-muted";
  }
}

function statusLabel(status: NeutralStatus): string {
  switch (status) {
    case "verified":
      return "Verified";
    case "pending":
      return "Pending";
    case "needs_more_information":
      return "Needs more information";
    default:
      return "Not started";
  }
}

function FlowIcon({ kind }: { kind: (typeof FLOW)[number]["icon"] }) {
  if (kind === "open") {
    return <IconOpenInNew className="mt-0.5 shrink-0 text-landing-muted" size={18} />;
  }
  if (kind === "webhook") {
    return <IconWebhook className="mt-0.5 shrink-0 text-landing-secondary" size={18} />;
  }
  return <IconShieldLock className="mt-0.5 shrink-0 text-landing-secondary" size={18} />;
}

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

  const canStart = status === "not_started" || status === "needs_more_information";

  return (
    <section
      className="min-h-full bg-landing-bg font-sans text-landing-ink antialiased"
      data-testid="customer-kyc-card"
      data-kyc-status={status}
    >
      <div className="border-b border-landing-outline-variant py-[clamp(2rem,5vw,3rem)]">
        <div className="mx-auto grid w-[min(calc(100%-2*clamp(1rem,3vw,1.5rem)),72rem)] gap-8 lg:grid-cols-2 lg:items-start">
          <div>
            <div
              className={cn(
                "mb-4 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold",
                statusBadgeClass(status),
              )}
              role="status"
            >
              {status === "verified" ? <IconVerified size={15} /> : <IconVerifiedUser size={15} />}
              {statusLabel(status)}
            </div>

            <h1 className="m-0 max-w-xl font-landing text-3xl leading-tight font-bold text-landing-ink sm:text-4xl">
              {copy.title}
            </h1>

            <p className="mt-4 max-w-xl text-base text-landing-muted">{copy.body}</p>

            {error ? (
              <p className="mt-4 m-0 text-sm text-danger" role="alert">
                {error}
              </p>
            ) : null}

            <div className="mt-6 flex flex-wrap gap-3">
              {canStart ? (
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-md border-0 bg-landing-primary px-4 py-3 text-sm font-semibold text-landing-on-primary hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-65"
                  disabled={pending}
                  data-testid="kyc-start"
                  onClick={() => void start()}
                >
                  <IconArrowForward size={18} />
                  {pending ? "Starting…" : "Verify your identity"}
                </button>
              ) : null}
              <a
                href="/billing"
                className="inline-flex items-center gap-2 rounded-md border border-landing-outline-variant bg-landing-surface-lowest px-4 py-3 text-sm font-semibold text-landing-ink no-underline hover:bg-landing-surface-low"
              >
                Back to billing
              </a>
            </div>

            <div className="mt-8 grid gap-3 sm:grid-cols-3">
              {TRUST.map((item) => (
                <div
                  key={item.title}
                  className="rounded-md border border-landing-outline-variant bg-landing-surface-lowest p-3"
                >
                  <span className="block text-sm font-semibold text-landing-ink">{item.title}</span>
                  <span className="mt-1 block text-xs text-landing-muted">{item.body}</span>
                </div>
              ))}
            </div>
          </div>

          <aside>
            <article className="rounded-[10px] border border-landing-outline-variant bg-landing-surface-lowest p-5 shadow-sm">
              <header className="mb-4 flex items-start justify-between gap-3">
                <div>
                  <h2 className="m-0 font-landing text-lg font-semibold text-landing-ink">
                    Identity verification flow
                  </h2>
                  <p className="m-0 mt-1 text-sm text-landing-muted">
                    Documents never upload to this application
                  </p>
                </div>
                <IconVerifiedUser className="shrink-0 text-landing-secondary" size={20} />
              </header>

              <ol className="m-0 flex list-none flex-col gap-3 p-0">
                {FLOW.map((step) => (
                  <li
                    key={step.label}
                    className="flex gap-3 rounded-md border border-landing-outline-variant bg-landing-surface-low p-3"
                  >
                    <FlowIcon kind={step.icon} />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-landing-ink">{step.label}</span>
                        <span className="font-mono text-xs text-landing-muted">{step.meta}</span>
                      </div>
                      <p className="m-0 text-sm text-landing-muted">{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </article>
          </aside>
        </div>
      </div>
    </section>
  );
}
