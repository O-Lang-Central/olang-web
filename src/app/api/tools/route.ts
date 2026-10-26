// FILE: olang-web/src/app/api/tools/route.ts
// STATUS: UPDATED - replace your existing file
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BACKEND = process.env.NL_TO_OL_URL || "http://127.0.0.1:3100";
const SECRET = process.env.NL_TO_OL_SECRET; // must match OLANG_SERVER_SECRET on the generator server

export async function GET() {
  try {
    const response = await fetch(`${BACKEND}/tools`, {
      headers: { "Content-Type": "application/json", ...(SECRET ? { "x-olang-secret": SECRET } : {}) },
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });

    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      console.error("[tools] non-JSON backend response", response.status, text.slice(0, 200));
      return NextResponse.json(
        { ok: false, error_code: "BAD_BACKEND_RESPONSE", message: `Generator returned HTTP ${response.status} with a non-JSON body.` },
        { status: 502 }
      );
    }
    return NextResponse.json(data, { status: response.status });
  } catch (err) {
    console.error("[tools] proxy error:", err);
    return NextResponse.json(
      { ok: false, error_code: "PROXY_ERROR", message: "Generator service unreachable." },
      { status: 503 }
    );
  }
}