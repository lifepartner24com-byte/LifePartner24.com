import { NextResponse } from "next/server";
import { z } from "zod";
import { handleApiError, NO_STORE_HEADERS } from "@/server/auth/http";
import { requireStaffPrincipal } from "@/server/auth/principals";
import {
  getStaffCaseFullProfile,
  getStaffCaseWorkspace,
  logCallAttempt,
  recordConsent,
  revealCasePhone,
  transitionCaseState,
} from "@/server/dal";
import type { CaseState, ClosedOutcome, TransitionId } from "@/server/domain/stateMachine";

const caseActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("reveal_phone"),
  }),
  z.object({
    action: z.literal("full_profile"),
  }),
  z.object({
    action: z.literal("log_call"),
    calledParty: z.enum(["submitter", "subject", "counterparty"]),
    calledDifferentNumber: z.boolean(),
    outcome: z.enum([
      "reached",
      "no_answer",
      "busy",
      "switched_off",
      "wrong_number",
      "declined",
      "callback_requested",
    ]),
    recordingNoticeGiven: z.boolean(),
    recordingConsent: z.enum(["yes", "no", "not_recorded"]),
    notes: z.string().max(1000).optional().nullable(),
    nextCallbackAt: z.number().int().positive().optional().nullable(),
  }),
  z.object({
    action: z.literal("record_consent"),
    profileId: z.string().min(4).max(64),
    consentType: z.enum([
      "listing",
      "share_details",
      "call_recording",
      "marketing",
    ]),
    scopeRef: z.string().max(120).optional(),
    status: z.enum(["granted", "withdrawn"]),
    givenBy: z.enum(["subject", "submitter"]),
    method: z.enum(["phone_call", "written", "in_person"]),
    callLogId: z.string().max(64).optional().nullable(),
    calledDifferentNumber: z.boolean().optional().nullable(),
    noticeVersion: z.string().min(1).max(32).default("2026.1"),
    purposeCode: z.string().min(1).max(64).default("verification"),
    evidenceNote: z.string().max(500).optional().nullable(),
  }),
  z.object({
    action: z.literal("transition"),
    transitionId: z.string().min(2).max(8),
    toState: z.string().min(2).max(40),
    expectedVersion: z.number().int().positive(),
    closedOutcome: z.enum(["Matched", "Withdrawn", "Expired", "Rejected"]).optional().nullable(),
    reasonCode: z.string().max(64).optional().nullable(),
    notes: z.string().max(1000).optional().nullable(),
    planId: z.string().max(64).optional().nullable(),
    checklist: z
      .object({
        submitterIdentity: z.boolean(),
        relationship: z.boolean(),
        subjectConsent: z.boolean(),
        minimumAge: z.boolean(),
        serviceExplained: z.boolean(),
        offsitePaymentExplained: z.boolean(),
        recordingNotice: z.boolean().optional(),
      })
      .optional()
      .nullable(),
  }),
]);

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: false });
    const { id } = await context.params;
    const workspace = getStaffCaseWorkspace(principal, id);
    return NextResponse.json(workspace, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to load case workspace");
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  try {
    const { principal } = await requireStaffPrincipal(req, { checkCsrf: true });
    const { id } = await context.params;
    const body = caseActionSchema.parse(await req.json());

    if (body.action === "reveal_phone") {
      const res = revealCasePhone(principal, id);
      return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "full_profile") {
      const res = getStaffCaseFullProfile(principal, id);
      return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
    }
    if (body.action === "log_call") {
      const res = logCallAttempt(principal, {
        caseId: id,
        calledParty: body.calledParty,
        calledDifferentNumber: body.calledDifferentNumber,
        outcome: body.outcome,
        recordingNoticeGiven: body.recordingNoticeGiven,
        recordingConsent: body.recordingConsent,
        notes: body.notes,
        nextCallbackAt: body.nextCallbackAt,
      });
      return NextResponse.json(res, { status: 201, headers: NO_STORE_HEADERS });
    }
    if (body.action === "record_consent") {
      const res = recordConsent(principal, {
        profileId: body.profileId,
        caseId: id,
        consentType: body.consentType,
        scopeRef: body.scopeRef ?? "",
        status: body.status,
        givenBy: body.givenBy,
        method: body.method,
        callLogId: body.callLogId,
        calledDifferentNumber: body.calledDifferentNumber,
        noticeVersion: body.noticeVersion,
        purposeCode: body.purposeCode,
        evidenceNote: body.evidenceNote,
      });
      return NextResponse.json(res, { status: 201, headers: NO_STORE_HEADERS });
    }

    const res = transitionCaseState(principal, {
      caseId: id,
      transitionId: body.transitionId as TransitionId,
      toState: body.toState as CaseState,
      expectedVersion: body.expectedVersion,
      closedOutcome: body.closedOutcome as ClosedOutcome | null | undefined,
      reasonCode: body.reasonCode,
      notes: body.notes,
      planId: body.planId,
      checklist: body.checklist,
    });
    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS });
  } catch (err) {
    return handleApiError(err, "Unable to update case");
  }
}
