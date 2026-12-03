"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  FINANCIAL_AUDIT_ACTIONS,
  humanizeAuditAction,
  pickAllowlistedMetadata,
  type AuditChainStatus,
  type AuditEventRow,
} from "@/shared/audit";
import { formatDisplayDate } from "@/lib/format-date";

type AuditViewerProps = {
  role: "ADMIN" | "FINANCE";
  initialEvents: AuditEventRow[];
  chain: AuditChainStatus;
  initialAction?: string;
  initialActorId?: string;
  initialFrom?: string;
  initialTo?: string;
  initialPage?: number;
  pageSize?: number;
  basePath: "/admin/audit" | "/finance/audit";
};

function toDateInput(iso?: string): string {
  return iso ? iso.slice(0, 10) : "";
}

export function AuditViewer({
  role,
  initialEvents,
  chain,
  initialAction = "",
  initialActorId = "",
  initialFrom = "",
  initialTo = "",
  initialPage = 1,
  pageSize = 50,
  basePath,
}: AuditViewerProps) {
  const router = useRouter();
  const [action, setAction] = useState(initialAction);
  const [actorId, setActorId] = useState(initialActorId);
  const [resource, setResource] = useState("");
  const [result, setResult] = useState("");
  const [from, setFrom] = useState(toDateInput(initialFrom));
  const [to, setTo] = useState(toDateInput(initialTo));

  const events = initialEvents.filter((e) => {
    if (role === "FINANCE" && !FINANCIAL_AUDIT_ACTIONS.has(e.action)) return false;
    if (resource && e.resourceType !== resource) return false;
    if (result && e.result !== result) return false;
    return true;
  });

  function buildParams(page: number): URLSearchParams {
    const params = new URLSearchParams();
    if (action.trim()) params.set("action", action.trim());
    if (actorId.trim()) params.set("actorId", actorId.trim());
    if (from) params.set("from", `${from}T00:00:00.000Z`);
    if (to) params.set("to", `${to}T23:59:59.999Z`);
    params.set("page", String(page));
    params.set("size", String(pageSize));
    return params;
  }

  function pushPage(page: number) {
    router.push(`${basePath}?${buildParams(page).toString()}`);
  }

  function onFilter(event: FormEvent) {
    event.preventDefault();
    pushPage(1);
  }

  return (
    <div className="grid gap-5" data-testid="audit-viewer" data-role={role}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="m-0 font-display text-2xl font-semibold">Audit</h1>
          <p className="mt-1 mb-0 text-muted">
            {role === "FINANCE"
              ? "Financial actions only. Metadata is allowlisted."
              : "Who did what. Metadata is allowlisted."}
          </p>
        </div>
        <p
          className="m-0 rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold"
          data-testid="audit-chain-status"
          role="status"
        >
          {chain.at
            ? `Verified up to ${formatDisplayDate(chain.at)}${chain.ok ? "" : " (break detected)"}`
            : "Verified up to — (empty log)"}
        </p>
      </header>

      <form
        className="flex flex-wrap items-end gap-3 rounded-md border border-border bg-surface px-4 py-3"
        onSubmit={onFilter}
        data-testid="audit-filters"
      >
        <label className="grid gap-1 text-xs font-semibold">
          Actor ID
          <input
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={actorId}
            onChange={(e) => setActorId(e.target.value)}
            data-testid="filter-actor"
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          Action
          <input
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="refund_approved"
            data-testid="filter-action"
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          Resource
          <input
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={resource}
            onChange={(e) => setResource(e.target.value)}
            placeholder="refund_request"
            data-testid="filter-resource"
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          Result
          <select
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={result}
            onChange={(e) => setResult(e.target.value)}
            data-testid="filter-result"
          >
            <option value="">All</option>
            <option value="success">success</option>
            <option value="denied">denied</option>
            <option value="failure">failure</option>
          </select>
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          From
          <input
            type="date"
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold">
          To
          <input
            type="date"
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <button
          type="submit"
          className="rounded-md border-0 bg-accent px-3 py-2 text-sm font-semibold text-white"
        >
          Apply
        </button>
      </form>

      {events.length === 0 ? (
        <p className="m-0 text-muted">No audit events match these filters.</p>
      ) : (
        <ul className="m-0 grid list-none gap-3 p-0" data-testid="audit-event-list">
          {events.map((e) => {
            const meta = pickAllowlistedMetadata(e.metadata);
            return (
              <li
                key={e.id}
                className="rounded-md border border-border bg-surface px-4 py-3"
                data-testid="audit-event-row"
                data-action={e.action}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="m-0 font-semibold" data-testid="audit-action-label">
                    {humanizeAuditAction(e.action)}
                  </p>
                  <p className="m-0 text-sm text-muted">{formatDisplayDate(e.at)}</p>
                </div>
                <p className="mt-1 mb-0 text-sm text-muted">
                  {e.resourceType}
                  {e.result ? ` · ${e.result}` : ""}
                  {e.actorRole ? ` · ${e.actorRole}` : ""}
                </p>
                {meta.length > 0 ? (
                  <dl
                    className="mt-2 grid gap-1 text-xs sm:grid-cols-2"
                    data-testid="audit-metadata"
                  >
                    {meta.map((pair) => (
                      <div key={pair.key}>
                        <dt className="inline text-muted">{pair.key}: </dt>
                        <dd className="m-0 inline font-mono">{pair.value}</dd>
                      </div>
                    ))}
                  </dl>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold disabled:opacity-50"
          disabled={initialPage <= 1}
          data-testid="audit-prev"
          onClick={() => pushPage(Math.max(1, initialPage - 1))}
        >
          Previous
        </button>
        <span className="self-center text-sm text-muted" data-testid="audit-page">
          Page {initialPage}
        </span>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold disabled:opacity-50"
          disabled={initialEvents.length < pageSize}
          data-testid="audit-next"
          onClick={() => pushPage(initialPage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
