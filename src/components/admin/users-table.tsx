"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiRequestError, apiJson } from "@/client/api";
import { dangerousActionHeaders } from "@/client/errors";
import { DangerousActionDialog } from "@/components/security/dangerous-action-dialog";
import type { AdminUserRow } from "@/shared/types/admin";

const STAFF_ROLES = ["SUPPORT", "FINANCE", "ADMIN"] as const;

type UsersTableProps = {
  initialUsers: AdminUserRow[];
  currentUserId: string;
  initialPage?: number;
  pageSize?: number;
};

type PendingAction =
  | { kind: "role"; id: string; role: string; previousRole: string }
  | { kind: "deactivate"; id: string }
  | { kind: "mfa-reset"; id: string };

export function UsersTable({
  initialUsers,
  currentUserId,
  initialPage = 1,
  pageSize = 6,
}: UsersTableProps) {
  const router = useRouter();
  const [users, setUsers] = useState(initialUsers);

  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);

  function pushPage(page: number) {
    const params = new URLSearchParams();
    params.set("page", String(page));
    params.set("size", String(pageSize));
    router.push(`/admin/users?${params.toString()}`);
  }
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [action, setAction] = useState<PendingAction | null>(null);
  const [clientRequestId, setClientRequestId] = useState<string | undefined>(undefined);

  async function execute(requestId: string, next: PendingAction) {
    setPendingId(next.id);
    setError(null);
    try {
      if (next.kind === "role") {
        await apiJson(`/api/admin/users/${next.id}`, {
          method: "PATCH",
          json: { role: next.role },
          headers: dangerousActionHeaders(requestId),
        });
        setUsers((prev) => prev.map((u) => (u.id === next.id ? { ...u, role: next.role } : u)));
        setNote("Change saved. Sessions for that user were revoked — next navigation requires sign-in.");
      } else if (next.kind === "deactivate") {
        await apiJson(`/api/admin/users/${next.id}`, {
          method: "PATCH",
          json: { isActive: false },
          headers: dangerousActionHeaders(requestId),
        });
        setUsers((prev) => prev.map((u) => (u.id === next.id ? { ...u, isActive: false } : u)));
        setNote("User deactivated. Sessions revoked.");
      } else {
        await apiJson(`/api/admin/users/${next.id}/mfa-reset`, {
          method: "POST",
          headers: dangerousActionHeaders(requestId),
        });
        setUsers((prev) => prev.map((u) => (u.id === next.id ? { ...u, mfaEnabled: false } : u)));
        setNote("MFA reset. Sessions revoked.");
      }
      setNeedsStepUp(false);
      setAction(null);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "STEP_UP_REQUIRED") {
        setNeedsStepUp(true);
        setError(err.message);
        return;
      }
      setError(err instanceof ApiRequestError ? err.message : "Action failed.");
    } finally {
      setPendingId(null);
    }
  }

  function dialogCopy(next: PendingAction): {
    title: string;
    consequence: string;
    confirmWord: string;
    confirmLabel: string;
  } {
    switch (next.kind) {
      case "role":
        return {
          title: "Change role?",
          consequence: "Role changes revoke sessions. The user must sign in again with the new role.",
          confirmWord: "ROLE",
          confirmLabel: "Confirm role change",
        };
      case "deactivate":
        return {
          title: "Deactivate user?",
          consequence: "The account becomes inactive and all sessions are revoked immediately.",
          confirmWord: "DEACTIVATE",
          confirmLabel: "Confirm deactivate",
        };
      case "mfa-reset":
        return {
          title: "Reset MFA?",
          consequence: "MFA factors are cleared and sessions are revoked. The user must re-enroll.",
          confirmWord: "RESET",
          confirmLabel: "Confirm MFA reset",
        };
    }
  }

  return (
    <div className="grid gap-4" data-testid="admin-users-table">
      <header>
        <h1 className="m-0 font-display text-2xl font-semibold">Users</h1>
        <p className="mt-1 mb-0 text-muted">Roles, activity, and MFA. Your own row is locked.</p>
      </header>

      {note ? (
        <p className="m-0 text-sm text-accent" data-testid="users-note" role="status">
          {note}
        </p>
      ) : null}
      {error && !action ? (
        <p className="m-0 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {action ? (
        <DangerousActionDialog
          open
          {...dialogCopy(action)}
          tone="danger"
          pending={pendingId === action.id}
          error={error}
          needsStepUp={needsStepUp}
          clientRequestId={clientRequestId}
          onClientRequestId={setClientRequestId}
          onConfirm={(id) => void execute(id, action)}
          onCancel={() => {
            setAction(null);
            setNeedsStepUp(false);
            setError(null);
          }}
          onStepUpSuccess={(id) => {
            setNeedsStepUp(false);
            setError(null);
            void execute(id, action);
          }}
          testId="dangerous-action-dialog"
          confirmTestId="users-action-confirm"
          confirmTextTestId="users-action-confirm-text"
          stepUpTestId="users-step-up"
        />
      ) : null}

      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-muted">
              <th className="px-3 py-2 font-semibold">Email</th>
              <th className="px-3 py-2 font-semibold">Role</th>
              <th className="px-3 py-2 font-semibold">Active</th>
              <th className="px-3 py-2 font-semibold">MFA</th>
              <th className="px-3 py-2 font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {users.map((row) => {
              const self = row.id === currentUserId;
              const staff = (STAFF_ROLES as readonly string[]).includes(row.role);
              return (
                <tr key={row.id} className="border-b border-border" data-testid={`user-row-${row.id}`}>
                  <td className="px-3 py-2.5">{row.email}</td>
                  <td className="px-3 py-2.5">
                    {self || !staff ? (
                      row.role
                    ) : (
                      <select
                        className="rounded-md border border-border bg-white px-2 py-1"
                        value={row.role}
                        disabled={pendingId === row.id}
                        aria-label={`Role for ${row.email}`}
                        data-testid={`user-role-${row.id}`}
                        onChange={(e) => {
                          const role = e.target.value;
                          if (role === row.role) return;
                          setError(null);
                          setNeedsStepUp(false);
                          setAction({
                            kind: "role",
                            id: row.id,
                            role,
                            previousRole: row.role,
                          });
                        }}
                      >
                        {STAFF_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="px-3 py-2.5">{row.isActive ? "Yes" : "No"}</td>
                  <td className="px-3 py-2.5">{row.mfaEnabled ? "Enabled" : "Off"}</td>
                  <td className="px-3 py-2.5">
                    {self ? (
                      <span className="text-muted" data-testid="user-self-locked">
                        Locked (you)
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="rounded-md border border-border bg-surface px-2 py-1 text-xs font-semibold disabled:opacity-50"
                          disabled={pendingId === row.id || !row.isActive}
                          data-testid={`user-deactivate-${row.id}`}
                          onClick={() => {
                            setError(null);
                            setNeedsStepUp(false);
                            setAction({ kind: "deactivate", id: row.id });
                          }}
                        >
                          Deactivate
                        </button>
                        <button
                          type="button"
                          className="rounded-md border border-border bg-surface px-2 py-1 text-xs font-semibold disabled:opacity-50"
                          disabled={pendingId === row.id}
                          data-testid={`user-mfa-reset-${row.id}`}
                          onClick={() => {
                            setError(null);
                            setNeedsStepUp(false);
                            setAction({ kind: "mfa-reset", id: row.id });
                          }}
                        >
                          MFA reset
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold disabled:opacity-50"
          disabled={initialPage <= 1}
          data-testid="users-prev"
          onClick={() => pushPage(Math.max(1, initialPage - 1))}
        >
          Previous
        </button>
        <span className="self-center text-sm text-muted" data-testid="users-page">
          Page {initialPage}
        </span>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center rounded-md border border-border bg-surface px-3 py-2 text-sm font-semibold disabled:opacity-50"
          disabled={initialUsers.length < pageSize}
          data-testid="users-next"
          onClick={() => pushPage(initialPage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
