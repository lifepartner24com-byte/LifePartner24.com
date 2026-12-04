import { NextResponse } from "next/server";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { downloadMemberDataExport } from "@/server/dal";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const { id } = await context.params;
    const { filename, content } = downloadMemberDataExport(principal, id);
    return new NextResponse(content, {
      status: 200,
      headers: {
        ...NO_STORE_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    return handleApiError(err, "Unable to download export");
  }
}
