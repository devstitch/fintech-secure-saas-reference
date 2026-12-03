"use client";

import { useRef, useState, type FormEvent } from "react";
import { CLIENT_REQUEST_ID_HEADER, dangerousActionHeaders, mapClientError } from "@/client/errors";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";
import { reconciliationFilename } from "@/shared/types/finance";

function dayStartIso(date: string): string {
  return `${date}T00:00:00.000Z`;
}

function dayEndIso(date: string): string {
  return `${date}T23:59:59.999Z`;
}

function parseFilename(contentDisposition: string | null, fallback: string): string {
  if (!contentDisposition) return fallback;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      return star[1].trim();
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(contentDisposition);
  return plain?.[1]?.trim() || fallback;
}

/**
 * Reconciliation CSV export — DangerousActionDialog + step-up (FH6-T2 / FH10).
 */
export function ReconciliationExport() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [lastFilename, setLastFilename] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clientRequestId, setClientRequestId] = useState<string | undefined>(undefined);
  const pendingRef = useRef(false);

  async function download(requestId: string, fromIso: string, toIso: string) {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/finance/exports/reconciliation", {
        method: "POST",
        credentials: "include",
        headers: {
          "content-type": "application/json",
          ...dangerousActionHeaders(requestId),
        },
        body: JSON.stringify({ from: fromIso, to: toIso }),
      });

      if (!res.ok) {
        let code = "INTERNAL";
        let bodyRequestId: string | undefined;
        try {
          const body = (await res.json()) as {
            error?: { code?: string; requestId?: string };
          };
          code = body.error?.code ?? code;
          bodyRequestId = body.error?.requestId;
        } catch {
          // ignore
        }
        const headerRequestId =
          typeof res.headers?.get === "function" ? res.headers.get("x-request-id") : null;
        const requestIdHdr = bodyRequestId ?? headerRequestId;
        if (code === "STEP_UP_REQUIRED") {
          setNeedsStepUp(true);
          setError(mapClientError({ status: res.status, code }));
          return;
        }
        setError(
          mapClientError({
            status: res.status,
            code,
            requestId: requestIdHdr,
          }),
        );
        return;
      }

      const expected = reconciliationFilename(fromIso, toIso);
      const filename = parseFilename(res.headers.get("content-disposition"), expected);
      setLastFilename(filename);

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNeedsStepUp(false);
      setConfirmOpen(false);
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!from || !to) {
      setError("Choose a from and to date.");
      return;
    }
    setError(null);
    setConfirmOpen(true);
  }

  return (
    <section
      className="grid gap-3 rounded-md border border-amber-300 bg-amber-50 px-5 py-4"
      data-testid="reconciliation-export"
    >
      <h2 className="m-0 font-display text-lg font-semibold text-amber-950">
        Reconciliation export
      </h2>
      <p
        className="m-0 rounded-md border border-amber-400 bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950"
        data-testid="export-policy-banner"
        role="status"
      >
        This export contains financial data — handle per policy
      </p>

      <form className="flex flex-wrap items-end gap-3" onSubmit={onSubmit}>
        <label className="grid gap-1 text-xs font-semibold text-amber-950">
          From
          <input
            type="date"
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            data-testid="export-from"
            required
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-amber-950">
          To
          <input
            type="date"
            className="rounded-md border border-border bg-white px-2 py-2 text-sm"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            data-testid="export-to"
            required
          />
        </label>
        <button
          type="submit"
          className="inline-flex cursor-pointer items-center rounded-md border-0 bg-amber-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-65"
          disabled={pending}
          data-testid="export-submit"
        >
          Download CSV
        </button>
      </form>

      {confirmOpen ? (
        <DangerousActionDialog
          open
          title="Export reconciliation?"
          consequence="This downloads a financial CSV. Confirm your identity if prompted. Handle the file per policy."
          confirmLabel={pending ? "Exporting…" : "Confirm export"}
          tone="warn"
          pending={pending}
          error={error}
          needsStepUp={needsStepUp}
          clientRequestId={clientRequestId}
          onClientRequestId={setClientRequestId}
          onConfirm={(id) => void download(id, dayStartIso(from), dayEndIso(to))}
          onCancel={() => {
            setConfirmOpen(false);
            setNeedsStepUp(false);
            setError(null);
          }}
          onStepUpSuccess={(id) => {
            setNeedsStepUp(false);
            setError(null);
            void download(id, dayStartIso(from), dayEndIso(to));
          }}
          testId="dangerous-action-dialog"
          confirmTestId="export-confirm"
          stepUpTestId="export-step-up"
        />
      ) : error ? (
        <p className="m-0 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {lastFilename ? (
        <p className="m-0 text-sm text-muted" data-testid="export-filename">
          Downloaded: {lastFilename}
        </p>
      ) : null}

      {/* Keep header name visible for source / debug without leaking into UI */}
      <span className="hidden" aria-hidden data-client-request-header={CLIENT_REQUEST_ID_HEADER} />
    </section>
  );
}
