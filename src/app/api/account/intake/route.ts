import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { deleteIntakeDraft, submitStage1Case } from "@/server/dal";

const intakeSchema = z.object({
  draftId: z.string().max(64).optional().nullable(),
  relationship: z.enum([
    "self",
    "son",
    "daughter",
    "brother",
    "sister",
    "friend",
    "relative",
  ]),
  subjectName: z.string().min(2).max(120),
  gender: z.enum(["male", "female"]),
  dobIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date of birth must be YYYY-MM-DD"),
  maritalStatus: z.enum([
    "never_married",
    "divorced",
    "widowed",
    "awaiting_divorce",
    "annulled",
  ]),
  religionId: z.string().min(1).max(64),
  casteId: z.string().max(64).optional().nullable(),
  denominationId: z.string().max(64).optional().nullable(),
  communityOther: z.string().max(120).optional().nullable(),
  stateId: z.string().min(1).max(64),
  cityId: z.string().max(64).optional().nullable(),
  educationSummary: z.string().max(180).optional().nullable(),
  occupationSummary: z.string().max(180).optional().nullable(),
  preferredCallWindow: z.string().max(120).optional().nullable(),
  callLanguage: z.enum(["en", "te", "hi"]).optional().nullable(),
  subjectCannotConsent: z.boolean().optional(),
  declarationsAccepted: z.object({
    authorised: z.boolean(),
    adultKnows: z.boolean(),
    privacyNotice: z.boolean(),
    offsitePaymentUnderstood: z.boolean(),
  }),
});

export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const body = intakeSchema.parse(await req.json());
    const result = submitStage1Case(principal, body);
    if (body.draftId) {
      deleteIntakeDraft(principal, body.draftId);
    }
    return NextResponse.json(result, { status: 201, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to submit Stage 1 request");
  }
}
