import { formatDisplayDate } from "@/lib/format-date";

export function ManualOverrideBadge({
  state,
  expiresAt,
}: {
  state: string | null;
  expiresAt: string | null;
}) {
  if (!state || !expiresAt) return null;
  const expiry = new Date(expiresAt);
  if (Number.isNaN(expiry.getTime()) || expiry.getTime() <= Date.now()) return null;

  return (
    <p
      className="m-0 inline-flex items-center rounded-md border border-red-400 bg-red-50 px-3 py-1.5 text-sm font-semibold text-red-900"
      data-testid="manual-override-badge"
    >
      Manual override until {formatDisplayDate(expiresAt)} ({state})
    </p>
  );
}
