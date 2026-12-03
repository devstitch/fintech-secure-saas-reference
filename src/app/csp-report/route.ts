import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * CSP violation reports (FH2 / docs/fintech/03 §7).
 * Accepts the browser report body and returns 204. Does not log the raw body (may contain
 * URLs); never stores card data. Not listed under /api — infrastructure reporting only.
 */
export async function POST(request: Request): Promise<Response> {
  // Drain the body so the connection closes cleanly; discard without logging.
  try {
    await request.arrayBuffer();
  } catch {
    // ignore malformed reports
  }
  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function GET(): Promise<Response> {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}
