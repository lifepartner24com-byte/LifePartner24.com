import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/server/dal";
import { generateId } from "@/server/services/crypto";

export function GET(): NextResponse {
  try {
    checkDatabaseHealth({
      kind: "system",
      job: "healthcheck",
      requestId: generateId(),
    });
    return NextResponse.json(
      { ok: true, service: "lifepartner24" },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json(
      { ok: false },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
