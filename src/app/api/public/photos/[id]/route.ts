import { NextResponse } from "next/server";
import { NotFoundError, readPublicShowcasePhoto } from "@/server/dal";
import { buildAnonymousPrincipal } from "@/server/auth/principals";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const anon = buildAnonymousPrincipal(req);
    const file = readPublicShowcasePhoto(anon, id);

    return new NextResponse(new Uint8Array(file.bytes), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Cache-Control": "public, max-age=300",
        "Cross-Origin-Resource-Policy": "same-origin",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (err) {
    if (err instanceof NotFoundError) {
      return NextResponse.json({ error: err.message }, { status: 404 });
    }
    return NextResponse.json({ error: "Unable to serve photo" }, { status: 500 });
  }
}
