import { NextResponse } from "next/server";
import { buildAnonymousPrincipal } from "@/server/auth/principals";
import { handleApiError } from "@/server/auth/http";
import { getPublicLookups } from "@/server/dal";

export function GET(req: Request): NextResponse {
  try {
    const principal = buildAnonymousPrincipal(req);
    const lookups = getPublicLookups(principal);
    return NextResponse.json(
      { lookups },
      {
        status: 200,
        headers: { "Cache-Control": "public, max-age=300" },
      },
    );
  } catch (err) {
    return handleApiError(err, "Unable to load lookups");
  }
}
