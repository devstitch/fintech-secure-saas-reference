/**
 * Minimal same-origin JSON client for UI forms.
 * Never put financial data in URLs, titles, toasts or storage.
 */

import { mapClientError } from "@/client/errors";

export type ApiErrorBody = {
  error?: {
    code?: string;
    message?: string;
    requestId?: string;
    fields?: Array<{ path: string; issue: string }>;
  };
};

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;

  constructor(status: number, code: string, message: string, requestId: string | null = null) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

export async function apiJson<T>(
  path: string,
  init?: RequestInit & { json?: unknown },
): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.json !== undefined) {
    headers.set("content-type", "application/json");
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
    body: init?.json !== undefined ? JSON.stringify(init.json) : init?.body,
  });

  if (!res.ok) {
    let code = "INTERNAL";
    let serverMessage: string | undefined;
    let bodyRequestId: string | undefined;
    try {
      const body = (await res.json()) as ApiErrorBody;
      code = body.error?.code ?? code;
      serverMessage = body.error?.message;
      bodyRequestId = body.error?.requestId;
    } catch {
      // ignore non-JSON error bodies
    }
    const headerRequestId =
      typeof res.headers?.get === "function" ? res.headers.get("x-request-id") : null;
    const requestId = bodyRequestId ?? headerRequestId;
    throw new ApiRequestError(
      res.status,
      code,
      mapClientError({
        status: res.status,
        code,
        requestId,
        serverMessage,
      }),
      requestId,
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}
