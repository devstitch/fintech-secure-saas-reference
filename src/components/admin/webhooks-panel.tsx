"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { dangerousActionHeaders } from "@/client/errors";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";
import { formatDisplayDate } from "@/lib/format-date";
import type { AdminWebhookEvent } from "@/shared/types/admin";

const STATUSES = ["RECEIVED", "PROCESSING", "PROCESSED", "RETRY", "DEAD", "IGNORED"] as const;

type WebhooksPanelProps = {
  initialEvents: AdminWebhookEvent[];
  initialStatus?: string;
  initialType?: string;
};

export function WebhooksPanel({
  initialEvents,
  initialStatus = "",
  initialType = "",
}: WebhooksPanelProps) {
  const router = useRouter();
  const [events, setEvents] = useState(initialEvents);
  const [status, setStatus] = useState(initialStatus);
  const [type, setType] = useState(initialType);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const [replayId, setReplayId] = useState<string | null>(null);
  const [replayReason, setReplayReason] = useState("");
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [recoverFrom, setRecoverFrom] = useState("");
  const [recoverTo, setRecoverTo] = useState("");
  const [needsStepUp, setNeedsStepUp] = useState<"replay" | "recover" | null>(null);
  const [pending, setPending] = useState(false);
  const [clientRequestId, setClientRequestId] = useState<string | undefined>(undefined);
  const replayReasonRef = useRef(replayReason);
  replayReasonRef.current = replayReason;
  const replayReasonInputRef = useRef<HTMLTextAreaElement | null>(null);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const needsStepUpRef = useRef(needsStepUp);
  needsStepUpRef.current = needsStepUp;

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (status) params.set("status", status);
    if (type.trim()) params.set("type", type.trim());
    router.push(`/admin/webhooks?${params.toString()}`);
  }

  async function submitReplay(requestId: string, opts?: { stepUpConfirmed?: boolean }) {
    if (!replayId || pendingRef.current) return;
    const reason = (
      replayReasonInputRef.current?.value ??
      replayReasonRef.current
    ).trim();
    if (reason.length < 10) {
      setError("Replay reason must be at least 10 characters.");
      return;
    }
    if (!opts?.stepUpConfirmed && needsStepUpRef.current !== "replay") {
      setNeedsStepUp("replay");
      setError("Confirm your identity to continue.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await apiJson<{ id: string; status: string }>(
        `/api/admin/webhooks/${replayId}/replay`,
        {
          method: "POST",
          json: { reason },
          headers: dangerousActionHeaders(requestId),
        },
      );
      setEvents((prev) =>
        prev.map((e) => (e.id === replayId ? { ...e, status: res.status, lastError: null } : e)),
      );
      setNote(`Replay queued — event status is now ${res.status}.`);
      setReplayId(null);
      setReplayReason("");
      setNeedsStepUp(null);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "STEP_UP_REQUIRED") {
        setNeedsStepUp("replay");
        setError(err.message);
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Replay failed.");
      }
    } finally {
      setPending(false);
    }
  }

  async function submitRecover(requestId: string, opts?: { stepUpConfirmed?: boolean }) {
    if (pendingRef.current || !recoverFrom || !recoverTo) {
      setError("Choose a recovery time window.");
      return;
    }
    if (!opts?.stepUpConfirmed && needsStepUpRef.current !== "recover") {
      setNeedsStepUp("recover");
      setError("Confirm your identity to continue.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await apiJson<{ found: number; inserted: number }>(
        "/api/admin/webhooks/recover",
        {
          method: "POST",
          json: {
            from: `${recoverFrom}T00:00:00.000Z`,
            to: `${recoverTo}T23:59:59.999Z`,
          },
          headers: dangerousActionHeaders(requestId),
        },
      );
      setNote(`Recovery queued — found ${res.found}, inserted ${res.inserted}.`);
      setNeedsStepUp(null);
      setRecoverOpen(false);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "STEP_UP_REQUIRED") {
        setNeedsStepUp("recover");
        setError(err.message);
      } else {
        setError(err instanceof ApiRequestError ? err.message : "Recovery failed.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="grid gap-5" data-testid="admin-webhooks-panel">
      <header>
        <h1 className="m-0 font-display text-2xl font-semibold">Webhooks</h1>
        <p className="mt-1 mb-0 text-muted">
          Inbox history only — no payloads. Replay and recover need step-up.
        </p>
      </header>

      <form
        className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface px-4 py-3"
        onSubmit={applyFilters}
        data-testid="webhooks-filters"
      >
        <label className="grid gap-1 text-xs font-semibold">
          Status
          <select
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          Type
          <input
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={type}
            onChange={(e) => setType(e.target.value)}
            placeholder="invoice.paid"
          />
        </label>
        <button
          type="submit"
          className="rounded-md border-0 bg-accent px-3 py-2 text-sm font-semibold text-white"
        >
          Apply
        </button>
      </form>

      {note ? (
        <p className="m-0 text-sm text-accent" data-testid="webhooks-note" role="status">
          {note}
        </p>
      ) : null}
      {error && !replayId && !recoverOpen ? (
        <p className="m-0 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full border-collapse text-left text-sm" data-testid="webhooks-table">
          <thead>
            <tr className="border-b border-border text-muted">
              <th className="px-3 py-2 font-semibold">Event</th>
              <th className="px-3 py-2 font-semibold">Type</th>
              <th className="px-3 py-2 font-semibold">Object</th>
              <th className="px-3 py-2 font-semibold">Status</th>
              <th className="px-3 py-2 font-semibold">Attempts</th>
              <th className="px-3 py-2 font-semibold">Received</th>
              <th className="px-3 py-2 font-semibold">Processed</th>
              <th className="px-3 py-2 font-semibold">Error</th>
              <th className="px-3 py-2 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id} className="border-b border-border">
                <td className="px-3 py-2.5 font-mono text-xs">{e.stripeEventId}</td>
                <td className="px-3 py-2.5">{e.type}</td>
                <td className="px-3 py-2.5 font-mono text-xs">{e.objectId}</td>
                <td className="px-3 py-2.5" data-testid={`webhook-status-${e.id}`}>
                  {e.status}
                </td>
                <td className="px-3 py-2.5">{e.attempts}</td>
                <td className="px-3 py-2.5">{formatDisplayDate(e.receivedAt)}</td>
                <td className="px-3 py-2.5">{formatDisplayDate(e.processedAt)}</td>
                <td className="px-3 py-2.5 text-xs text-muted">{e.lastError ?? "—"}</td>
                <td className="px-3 py-2.5">
                  {e.status === "DEAD" ? (
                    <button
                      type="button"
                      className="rounded-md border border-red-300 bg-red-50 px-2 py-1 text-xs font-semibold text-red-900"
                      data-testid={`webhook-replay-open-${e.id}`}
                      onClick={() => {
                        setReplayId(e.id);
                        setNeedsStepUp(null);
                        setError(null);
                        setClientRequestId(undefined);
                      }}
                    >
                      Replay
                    </button>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {replayId ? (
        <div data-testid="webhook-replay-dialog">
          <DangerousActionDialog
            open
            title="Replay dead event?"
            consequence="Replaying re-queues a dead webhook. Provide a written reason and confirm your identity."
            confirmLabel={pending ? "Replaying…" : "Replay"}
            tone="danger"
            pending={pending}
            error={error}
            needsStepUp={needsStepUp === "replay"}
            clientRequestId={clientRequestId}
            onClientRequestId={setClientRequestId}
            onConfirm={(id) => void submitReplay(id)}
            onCancel={() => {
              setReplayId(null);
              setReplayReason("");
              setNeedsStepUp(null);
              setError(null);
            }}
            onStepUpSuccess={(id) => {
              setNeedsStepUp(null);
              setError(null);
              void submitReplay(id, { stepUpConfirmed: true });
            }}
            testId="dangerous-action-dialog"
            confirmTestId="webhook-replay-submit"
            stepUpTestId="webhooks-step-up"
          >
            <label className="grid gap-1.5 text-sm font-semibold">
              Reason (required)
              <textarea
                ref={replayReasonInputRef}
                className="min-h-20 rounded-md border border-border bg-white px-2.5 py-2"
                value={replayReason}
                onChange={(e) => {
                  replayReasonRef.current = e.target.value;
                  setReplayReason(e.target.value);
                }}
                data-testid="webhook-replay-reason"
              />
            </label>
          </DangerousActionDialog>
        </div>
      ) : null}

      <section
        className="rounded-md border border-amber-300 bg-amber-50 px-5 py-4"
        data-testid="webhook-recover"
      >
        <h2 className="m-0 font-display text-lg font-semibold text-amber-950">
          Recover missed events
        </h2>
        <p className="mt-1 text-sm text-amber-900">Time window + step-up. No payloads are shown.</p>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs font-semibold">
            From
            <input
              type="date"
              className="rounded-md border border-border bg-white px-2 py-2"
              value={recoverFrom}
              onChange={(e) => setRecoverFrom(e.target.value)}
              data-testid="recover-from"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold">
            To
            <input
              type="date"
              className="rounded-md border border-border bg-white px-2 py-2"
              value={recoverTo}
              onChange={(e) => setRecoverTo(e.target.value)}
              data-testid="recover-to"
            />
          </label>
          <button
            type="button"
            className="rounded-md border-0 bg-amber-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-65"
            disabled={pending}
            data-testid="recover-submit"
            onClick={() => {
              setError(null);
              setNeedsStepUp(null);
              setClientRequestId(undefined);
              setRecoverOpen(true);
            }}
          >
            Recover
          </button>
        </div>
      </section>

      {recoverOpen ? (
        <DangerousActionDialog
          open
          title="Recover missed webhooks?"
          consequence="This pulls events from the provider for the selected window. Confirm your identity before continuing."
          confirmLabel={pending ? "Recovering…" : "Confirm recover"}
          tone="warn"
          pending={pending}
          error={error}
          needsStepUp={needsStepUp === "recover"}
          clientRequestId={clientRequestId}
          onClientRequestId={setClientRequestId}
          onConfirm={(id) => void submitRecover(id)}
          onCancel={() => {
            setRecoverOpen(false);
            setNeedsStepUp(null);
            setError(null);
          }}
          onStepUpSuccess={(id) => {
            setNeedsStepUp(null);
            setError(null);
            void submitRecover(id, { stepUpConfirmed: true });
          }}
          testId="dangerous-action-dialog"
          confirmTestId="recover-confirm"
          stepUpTestId="webhooks-step-up"
        />
      ) : null}
    </div>
  );
}
