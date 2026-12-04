import { NextResponse } from "next/server";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  uploadMemberPhoto,
  ValidationError,
} from "@/server/dal";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { MAX_PHOTO_INPUT_BYTES } from "@/server/services/uploadPipeline";

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const formData = await req.formData();
    const profileId = String(formData.get("profileId") ?? "");
    const rightsDeclared = formData.get("rightsDeclared") === "true";
    const file = formData.get("file");

    if (!profileId || !(file instanceof File)) {
      return NextResponse.json({ error: "Missing profileId or file" }, { status: 400 });
    }
    if (file.size > MAX_PHOTO_INPUT_BYTES) {
      return NextResponse.json({ error: "Photo exceeds 10 MB limit" }, { status: 413 });
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const result = await uploadMemberPhoto(principal, {
      profileId,
      fileBuffer: buf,
      rightsDeclared,
    });

    return NextResponse.json(result, {
      status: 201,
      headers: { "Cache-Control": "private, no-store" },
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
    if (err instanceof ConflictError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    if (err instanceof ValidationError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: "Photo upload failed" }, { status: 500 });
  }
}
