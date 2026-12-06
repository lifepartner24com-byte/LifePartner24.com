import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireMemberPrincipal } from "@/server/auth/principals";
import { getMemberProfileDetail, saveStage2Biodata } from "@/server/dal";

const stage2Schema = z.object({
  heightCm: z.number().int().min(120).max(230).optional().nullable(),
  diet: z.string().max(40).optional().nullable(),
  smoke: z.string().max(40).optional().nullable(),
  drink: z.string().max(40).optional().nullable(),
  motherTongueId: z.string().max(64).optional().nullable(),
  religionId: z.string().min(1).max(64).optional(),
  casteId: z.string().max(64).optional().nullable(),
  denominationId: z.string().max(64).optional().nullable(),
  communityOther: z.string().max(120).optional().nullable(),
  educationSummary: z.string().max(180).optional().nullable(),
  occupationSummary: z.string().max(180).optional().nullable(),
  subjectName: z.string().max(120).optional().nullable(),
  gender: z.enum(["male", "female"]).optional().nullable(),
  dobIso: z.string().optional().nullable(),
  fullName: z.string().max(160).optional().nullable(),
  weightKg: z.number().int().min(30).max(200).optional().nullable(),
  complexion: z.string().max(40).optional().nullable(),
  bodyType: z.string().max(40).optional().nullable(),
  disabilityNote: z.string().max(300).optional().nullable(),
  languagesKnown: z.array(z.string().max(40)).optional(),
  childrenCount: z.number().int().min(0).max(10).optional().nullable(),
  hobbies: z.string().max(300).optional().nullable(),
  birthTimePlace: z.string().max(160).optional().nullable(),
  gotra: z.string().max(80).optional().nullable(),
  nakshatra: z.string().max(80).optional().nullable(),
  rashi: z.string().max(80).optional().nullable(),
  dosham: z.string().max(80).optional().nullable(),
  churchDiocese: z.string().max(120).optional().nullable(),
  highestQualificationId: z.string().max(64).optional().nullable(),
  institution: z.string().max(140).optional().nullable(),
  additionalQualifications: z.string().max(240).optional().nullable(),
  designation: z.string().max(120).optional().nullable(),
  employer: z.string().max(120).optional().nullable(),
  employmentType: z.string().max(40).optional().nullable(),
  workCityId: z.string().max(64).optional().nullable(),
  annualIncome: z.string().max(80).optional().nullable(),
  family: z
    .object({
      fatherOccupation: z.string().max(120).optional(),
      motherOccupation: z.string().max(120).optional(),
      siblings: z.string().max(160).optional(),
      nativePlace: z.string().max(120).optional(),
      familyValues: z.string().max(120).optional(),
    })
    .optional()
    .nullable(),
  familyContactPhone: z.string().max(20).optional().nullable(),
  alternatePhone: z.string().max(20).optional().nullable(),
  address: z.string().max(400).optional().nullable(),
  preferences: z.object({
    ageMin: z.number().int().min(18).max(85),
    ageMax: z.number().int().min(18).max(85),
    heightMinCm: z.number().int().min(120).max(230).optional().nullable(),
    heightMaxCm: z.number().int().min(120).max(230).optional().nullable(),
    maritalStatuses: z.array(z.string().max(40)).min(1),
    religionIds: z.array(z.string().max(64)).optional(),
    casteIds: z.array(z.string().max(64)).optional(),
    denominationIds: z.array(z.string().max(64)).optional(),
    educationMinRank: z.number().int().min(1).max(10).optional().nullable(),
    occupationIds: z.array(z.string().max(64)).optional(),
    stateIds: z.array(z.string().max(64)).optional(),
    cityIds: z.array(z.string().max(64)).optional(),
    diets: z.array(z.string().max(40)).optional(),
    strictFlags: z.record(z.string(), z.boolean()).optional(),
    otherExpectations: z.string().max(600).optional().nullable(),
  }),
  visibility: z
    .record(
      z.enum([
        "religion",
        "caste",
        "horoscope",
        "income",
        "family",
        "photos",
        "contact",
      ]),
      z.enum(["staff_only", "after_mutual_consent"]),
    )
    .optional(),
  grantCategoryConsents: z
    .array(
      z.enum([
        "cat_religion",
        "cat_caste",
        "cat_horoscope",
        "cat_photos",
        "cat_income",
        "cat_family",
      ]),
    )
    .optional(),
  showcasePublic: z.boolean().optional(),
  submitForReview: z.boolean().optional(),
  expectedCaseVersion: z.number().int().optional(),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: false });
    const { id } = await context.params;
    const detail = getMemberProfileDetail(principal, id);
    return NextResponse.json(detail, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load Stage 2 profile");
  }
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { principal } = requireMemberPrincipal(req, { checkCsrf: true });
    const { id } = await context.params;
    const body = stage2Schema.parse(await req.json());
    const res = saveStage2Biodata(principal, id, body);
    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to save Stage 2 biodata");
  }
}
