import { and, desc, eq } from "drizzle-orm";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  cases,
  consentRecords,
  profiles,
  riskFlags,
  staffAlerts,
} from "@/server/db/schema";
import { encryptField, generateId } from "@/server/services/crypto";
import { writeAuditInTx } from "./audit";
import { assertStaffPermission } from "./permissions";
import {
  ForbiddenError,
  NotFoundError,
  ValidationError,
  type Principal,
} from "./types";

export type ConsentType =
  | "listing"
  | "cat_religion"
  | "cat_caste"
  | "cat_horoscope"
  | "cat_photos"
  | "cat_income"
  | "cat_family"
  | "share_details"
  | "call_recording"
  | "marketing"
  | "public_showcase";

export type ConsentGivenBy = "subject" | "submitter";
export type ConsentMethod = "phone_call" | "in_app" | "written" | "in_person";

export function recordConsent(
  principal: Principal,
  input: {
    profileId: string;
    caseId?: string | null;
    consentType: ConsentType;
    scopeRef?: string;
    status: "granted" | "withdrawn";
    givenBy: ConsentGivenBy;
    method: ConsentMethod;
    callLogId?: string | null;
    calledDifferentNumber?: boolean | null;
    noticeVersion: string;
    purposeCode: string;
    evidenceNote?: string | null;
    now?: number;
    db?: AppDb;
  },
): { id: string; flaggedSameNumber: boolean } {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();
  const scopeRef = input.scopeRef ?? "";

  const profileRow = db
    .select({
      id: profiles.id,
      accountId: profiles.accountId,
    })
    .from(profiles)
    .where(eq(profiles.id, input.profileId))
    .get();
  if (!profileRow) {
    throw new NotFoundError("Profile not found");
  }

  let caseRow:
    | {
        id: string;
        assignedDeskId: string | null;
        assignedMatchmakerId: string | null;
      }
    | undefined;
  if (input.caseId) {
    caseRow = db
      .select({
        id: cases.id,
        assignedDeskId: cases.assignedDeskId,
        assignedMatchmakerId: cases.assignedMatchmakerId,
      })
      .from(cases)
      .where(and(eq(cases.id, input.caseId), eq(cases.profileId, input.profileId)))
      .get();
    if (!caseRow) {
      throw new NotFoundError("Case not found");
    }
  }

  const isSubjectCallConsent =
    input.consentType === "listing" || input.consentType === "share_details";

  if (principal.kind === "member") {
    if (profileRow.accountId !== principal.accountId) {
      throw new NotFoundError("Profile not found");
    }
    if (isSubjectCallConsent && input.status === "granted") {
      throw new ForbiddenError(
        "Listing and share-details consents must be verified and recorded by staff",
      );
    }
  } else if (principal.kind === "staff") {
    const perm = input.consentType === "share_details" ? "P11" : "P10";
    assertStaffPermission(principal, perm, {
      assignedDeskId: caseRow?.assignedDeskId,
      assignedMatchmakerId: caseRow?.assignedMatchmakerId,
    });
  } else if (principal.kind !== "system") {
    throw new ForbiddenError("Authentication required");
  }

  if (isSubjectCallConsent && input.status === "granted") {
    if (input.givenBy !== "subject" || input.method === "in_app") {
      throw new ValidationError(
        "Subject listing/share consent must be given by the subject outside in-app",
      );
    }
    if (input.consentType === "share_details" && !scopeRef) {
      throw new ValidationError("share_details consent requires introduction scopeRef");
    }
  }

  if (input.method === "phone_call") {
    if (!input.callLogId) {
      throw new ValidationError("Phone-call consent requires a callLogId");
    }
    if (
      isSubjectCallConsent &&
      input.status === "granted" &&
      input.calledDifferentNumber === undefined
    ) {
      throw new ValidationError(
        "calledDifferentNumber must be recorded for phone-call subject consents",
      );
    }
    if (
      isSubjectCallConsent &&
      input.status === "granted" &&
      input.calledDifferentNumber === null
    ) {
      throw new ValidationError(
        "calledDifferentNumber must be boolean for phone-call subject consents",
      );
    }
  }

  const consentId = generateId();
  const evidenceNoteEnc = input.evidenceNote
    ? encryptField("consent_records", "evidence_note_enc", consentId, input.evidenceNote)
    : null;

  let flaggedSameNumber = false;

  db.transaction(() => {
    db.insert(consentRecords)
      .values({
        id: consentId,
        profileId: input.profileId,
        caseId: input.caseId ?? null,
        consentType: input.consentType,
        scopeRef,
        status: input.status,
        givenBy: input.givenBy,
        method: input.method,
        callLogId: input.callLogId ?? null,
        calledDifferentNumber:
          input.calledDifferentNumber === undefined || input.calledDifferentNumber === null
            ? null
            : input.calledDifferentNumber
              ? 1
              : 0,
        recordedByStaffId: principal.kind === "staff" ? principal.staffId : null,
        recordedViaAccountId: principal.kind === "member" ? principal.accountId : null,
        noticeVersion: input.noticeVersion,
        purposeCode: input.purposeCode,
        evidenceNoteEnc,
        createdAt: now,
      })
      .run();

    // Approved change 4: if subject-consent phone call used the same number as submitter's,
    // automatically flag the case for desk-lead review.
    if (
      isSubjectCallConsent &&
      input.status === "granted" &&
      input.method === "phone_call" &&
      input.calledDifferentNumber === false
    ) {
      flaggedSameNumber = true;
      db.insert(riskFlags)
        .values({
          id: generateId(),
          accountId: profileRow.accountId,
          kind: "same_number_consent",
          detail: `Subject ${input.consentType} consent call used submitter number (case=${input.caseId ?? "none"})`,
          status: "open",
          createdAt: now,
        })
        .run();

      db.insert(staffAlerts)
        .values({
          id: generateId(),
          kind: "desk_lead_review",
          targetRole: "admin",
          caseId: input.caseId ?? null,
          createdAt: now,
        })
        .run();
    }

    writeAuditInTx(principal, db, {
      action: "consent.record",
      entityType: "consent_record",
      entityId: consentId,
      caseId: input.caseId ?? null,
      outcome: "success",
      metadata: {
        consentType: input.consentType,
        status: input.status,
        flaggedSameNumber,
      },
    });
  });

  return { id: consentId, flaggedSameNumber };
}

export function getLatestConsentStatus(
  _principal: Principal,
  profileId: string,
  consentType: ConsentType,
  scopeRef = "",
  options: { db?: AppDb } = {},
): { id: string; status: "granted" | "withdrawn" } | null {
  const db = options.db ?? getDbConnection().db;
  const row = db
    .select({
      id: consentRecords.id,
      status: consentRecords.status,
    })
    .from(consentRecords)
    .where(
      and(
        eq(consentRecords.profileId, profileId),
        eq(consentRecords.consentType, consentType),
        eq(consentRecords.scopeRef, scopeRef),
      ),
    )
    .orderBy(desc(consentRecords.createdAt))
    .limit(1)
    .get();

  if (!row) return null;
  return {
    id: row.id,
    status: row.status as "granted" | "withdrawn",
  };
}

export function listConsentRegister(
  principal: Principal,
  profileId: string,
  options: { db?: AppDb } = {},
) {
  const db = options.db ?? getDbConnection().db;
  const profileRow = db
    .select({
      id: profiles.id,
      accountId: profiles.accountId,
      currentCaseId: profiles.currentCaseId,
    })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .get();
  if (!profileRow) throw new NotFoundError("Profile not found");

  if (principal.kind === "member") {
    if (profileRow.accountId !== principal.accountId) {
      throw new NotFoundError("Profile not found");
    }
  } else if (principal.kind === "staff") {
    const caseRow = profileRow.currentCaseId
      ? db
          .select({
            assignedDeskId: cases.assignedDeskId,
            assignedMatchmakerId: cases.assignedMatchmakerId,
          })
          .from(cases)
          .where(eq(cases.id, profileRow.currentCaseId))
          .get()
      : undefined;
    assertStaffPermission(principal, "P12", {
      assignedDeskId: caseRow?.assignedDeskId,
      assignedMatchmakerId: caseRow?.assignedMatchmakerId,
    });
  } else {
    throw new ForbiddenError("Authentication required");
  }

  return db
    .select({
      id: consentRecords.id,
      consentType: consentRecords.consentType,
      scopeRef: consentRecords.scopeRef,
      status: consentRecords.status,
      givenBy: consentRecords.givenBy,
      method: consentRecords.method,
      calledDifferentNumber: consentRecords.calledDifferentNumber,
      noticeVersion: consentRecords.noticeVersion,
      purposeCode: consentRecords.purposeCode,
      createdAt: consentRecords.createdAt,
    })
    .from(consentRecords)
    .where(eq(consentRecords.profileId, profileId))
    .orderBy(desc(consentRecords.createdAt))
    .all();
}
