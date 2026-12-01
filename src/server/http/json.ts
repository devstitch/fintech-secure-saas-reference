import "server-only";

/** JSON response helper with Cache-Control: no-store. */
export function json(status: number, data: unknown, init?: ResponseInit): Response {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, ...init, headers });
}
