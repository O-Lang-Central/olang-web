import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Use the same backend URL your generate route uses
const BACKEND = process.env.NL_TO_OL_URL || process.env.GRAAS_BACKEND_URL || "http://localhost:3100";

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error_code: "INVALID_JSON", message: "Request body must be JSON." },
      { status: 400 }
    );
  }

  const { nodes, edges, name = "My Workflow", inputs = [] } = body as any;

  if (!Array.isArray(nodes) || !Array.isArray(edges)) {
    return NextResponse.json(
      { ok: false, error_code: "INVALID_PAYLOAD", message: "Nodes and edges arrays are required." },
      { status: 400 }
    );
  }

  try {
    const response = await fetch(`${BACKEND}/compile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodes, edges, name, inputs }),
      signal: req.signal,
      cache: "no-store",
    });

    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      console.error("[compile] non-JSON backend response", response.status, text.slice(0, 200));
      return NextResponse.json(
        { ok: false, error_code: "BAD_BACKEND_RESPONSE", message: "Compiler returned non-JSON." },
        { status: 502 }
      );
    }

    // Pass the status and body through unchanged
    return NextResponse.json(data, { status: response.status });
  } catch (err) {
    if (req.signal.aborted) {
      return new NextResponse(null, { status: 499 });
    }
    console.error("[compile] proxy error:", err);
    return NextResponse.json(
      { ok: false, error_code: "PROXY_ERROR", message: "Compiler service unreachable." },
      { status: 503 }
    );
  }
}