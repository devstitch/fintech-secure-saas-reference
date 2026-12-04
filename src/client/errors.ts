/**
 * Client-facing error copy (FH10 / docs/fintech/07 §3 rule 6).
 * Never include roles, resource details, or why authorization failed.
 */

export const CLIENT_REQUEST_ID_HEADER = "x-client-request-id";

export function newClientRequestId(): string {
  return crypto.randomUUID();
}

/** Headers for a dangerous mutation — same id for client request + Idempotency-Key. */
export function dangerousActionHeaders(clientRequestId: string): Record<string, string> {
  return {
    [CLIENT_REQUEST_ID_HEADER]: clientRequestId,
    "Idempotency-Key": clientRequestId,
  };
}

export function mapClientError(input: {
  status: number;
  code: string;
  requestId?: string | null;
  serverMessage?: string;
}): string {
  const { status, code, requestId, serverMessage } = input;

  if (code === "MFA_REQUIRED") return "Multi-factor authentication is required.";
  if (code === "STEP_UP_REQUIRED") return "Confirm your identity to continue.";
  if (code === "VALIDATION_FAILED") return "Check the form and try again.";
  if (code === "UNAUTHENTICATED" || status === 401) return "Sign in to continue.";
  if (code === "RATE_LIMITED" || status === 429) {
    return "Too many attempts. Wait and try again.";
  }
  if (code === "CONFLICT" || status === 409) return "This changed — refresh";
  if (status === 403) return "You don't have permission for this action.";
  if (status === 404) return "Not found.";
  if (status >= 500) {
    return requestId
      ? `Something went wrong. Request ID: ${requestId}`
      : "Something went wrong. Try again.";
  }
  return serverMessage || "Request failed.";
}

/** Safe copy for UI tests — these strings must never name roles or resources. */
export const SAFE_FORBIDDEN_MESSAGE = "You don't have permission for this action.";
export const SAFE_NOT_FOUND_MESSAGE = "Not found.";
