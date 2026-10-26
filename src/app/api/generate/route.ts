import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 150; // seconds; honoured on hosts that support it (e.g. Vercel)

// Server-side only. Falls back to the local dev server.
const BACKEND = process.env.NL_TO_OL_URL || "http://localhost:3100";
const MAX_DESCRIPTION = 4000; // keep in sync with the page and the generator
const BACKEND_TIMEOUT_MS = 130_000; // the generator's own deadline is 120s

// Abort when the browser cancels OR the backend takes too long.
function withTimeout(signal: AbortSignal, ms: number): AbortSignal {
  const timeout = AbortSignal.timeout(ms);
  const any = (AbortSignal as unknown as { any?: (s: AbortSignal[]) => AbortSignal }).any;
  return typeof any === "function" ? any([signal, timeout]) : timeout;
}

const fail = (status: number, error_code: string, message: string) =>
  NextResponse.json({ ok: false, error_code, message }, { status });

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return fail(400, "INVALID_JSON", "Request body must be JSON.");
  }

  const description = (body as { description?: unknown })?.description;
  if (typeof description !== "string" || !description.trim()) {
    return fail(400, "MISSING_DESCRIPTION", "Description is required");
  }
  if (description.length > MAX_DESCRIPTION) {
    return fail(400, "DESCRIPTION_TOO_LONG", `Description exceeds ${MAX_DESCRIPTION} characters.`);
  }

  try {
    const response = await fetch(`${BACKEND}/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ description }),
      signal: withTimeout(req.signal, BACKEND_TIMEOUT_MS),
      cache: "no-store",
    });

    // Gateways and crashes return HTML or plain text; don't let that look like "unreachable".
    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      console.error("[generate] non-JSON backend response", response.status, text.slice(0, 200));
      return fail(502, "BAD_BACKEND_RESPONSE", `Generator returned HTTP ${response.status} with a non-JSON body.`);
    }

    // Pass the status and body through unchanged (200, 422 PII, 4xx/5xx failures all carry ok/error_code).
    return NextResponse.json(data, { status: response.status });
  } catch (err) {
    if (req.signal.aborted) {
      return new NextResponse(null, { status: 499 }); // client cancelled; nobody is listening
    }
    const name = err instanceof Error ? err.name : "";
    if (name === "TimeoutError" || name === "AbortError") {
      return fail(504, "BACKEND_TIMEOUT", "The generator took too long to respond.");
    }
    console.error("[generate] proxy error:", err);
    return fail(503, "PROXY_ERROR", "Generator service unreachable. Is it running?");
  }
}