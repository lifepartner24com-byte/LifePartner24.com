import { NextResponse } from "next/server";
import {
  authorizeAndReadProtectedFile,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "@/server/dal";
import { requireMemberPrincipal, requireStaffPrincipal } from "@/server/auth/principals";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const variant = url.searchParams.get("variant") ?? "webp";
    const exp = Number(url.searchParams.get("exp") ?? "0");
    const sig = url.searchParams.get("sig") ?? "";
    const secFetchSite = req.headers.get("sec-fetch-site");

    const host = (req.headers.get("host") ?? "").toLowerCase();
    const isDesk = host.startsWith("desk.");

    const { principal } = isDesk
      ? await requireStaffPrincipal(req, { checkCsrf: false })
      : requireMemberPrincipal(req, { checkCsrf: false });

    const file = authorizeAndReadProtectedFile(principal, {
      fileId: id,
      variant,
      exp,
      sig,
      secFetchSite,
    });

    return new NextResponse(new Uint8Array(file.bytes), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Cache-Control": "private, no-store, max-age=0",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    if (err instanceof ForbiddenError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    return NextResponse.json({ error: "Unable to serve file" }, { status: 500 });
  }
}
