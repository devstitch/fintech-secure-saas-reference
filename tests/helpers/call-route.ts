import type { NextRequest } from "next/server";

type RouteHandler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response> | Response;

/**
 * Invoke a Route Handler export with a real Request for integration tests.
 */
export async function callRoute(
  handler: RouteHandler,
  init: {
    method?: string;
    url?: string;
    headers?: HeadersInit;
    body?: BodyInit | null;
    params?: Record<string, string>;
  } = {},
): Promise<Response> {
  const url = init.url ?? "http://localhost:3000/api/health";
  const request = new Request(url, {
    method: init.method ?? "GET",
    headers: init.headers,
    body: init.body,
  }) as NextRequest;

  return handler(request, {
    params: Promise.resolve(init.params ?? {}),
  });
}
