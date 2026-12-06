import type { Db } from "mongodb";
import { getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import { encryptField, generateId } from "@/services/crypto";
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

export async function recordConsent(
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
    db?: Db;
  },
): Promise<{ id: string; flaggedSameNumber: boolean }> {
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();
  const scopeRef = input.scopeRef ?? "";

  const profileRow = await cols.profiles.findOne(
    { id: input.profileId },
    { projection: { id: 1, accountId: 1 } },
  );
  if (!profileRow) {
    throw new NotFoundError("Profile not found");
  }

  let caseRow:
    | {
        id: string;
        assignedDeskId: string | null;
        assignedMatchmakerId: string | null;
      }
    | null = null;
  if (input.caseId) {
    caseRow = await cols.cases.findOne(
      { id: input.caseId, profileId: input.profileId },
      { projection: { id: 1, assignedDeskId: 1, assignedMatchmakerId: 1 } },
    );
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

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await txCols.consentRecords.insertOne({
      _id: consentId,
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
    });

    if (
      isSubjectCallConsent &&
      input.status === "granted" &&
      input.method === "phone_call" &&
      input.calledDifferentNumber === false
    ) {
      flaggedSameNumber = true;
      const rfId = generateId();
      await txCols.riskFlags.insertOne({
        _id: rfId,
        id: rfId,
        accountId: profileRow.accountId,
        kind: "same_number_consent",
        detail: `Subject ${input.consentType} consent call used submitter number (case=${input.caseId ?? "none"})`,
        status: "open",
        createdAt: now,
        reviewedBy: null,
      });

      const alertId = generateId();
      await txCols.staffAlerts.insertOne({
        _id: alertId,
        id: alertId,
        kind: "desk_lead_review",
        targetRole: "admin",
        caseId: input.caseId ?? null,
        staffUserId: null,
        createdAt: now,
        acknowledgedBy: null,
        acknowledgedAt: null,
      });
    }

    await writeAuditInTx(principal, txDb, {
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
  }, db);

  return { id: consentId, flaggedSameNumber };
}

export async function getLatestConsentStatus(
  _principal: Principal,
  profileId: string,
  consentType: ConsentType,
  scopeRef = "",
  options: { db?: Db } = {},
): Promise<{ id: string; status: "granted" | "withdrawn" } | null> {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const row = await cols.consentRecords
    .find(
      { profileId, consentType, scopeRef },
      { sort: { createdAt: -1 }, limit: 1, projection: { id: 1, status: 1 } },
    )
    .next();

  if (!row) return null;
  return {
    id: row.id,
    status: row.status as "granted" | "withdrawn",
  };
}

export async function listConsentRegister(
  principal: Principal,
  profileId: string,
  options: { db?: Db } = {},
) {
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const profileRow = await cols.profiles.findOne(
    { id: profileId },
    { projection: { id: 1, accountId: 1, currentCaseId: 1 } },
  );
  if (!profileRow) throw new NotFoundError("Profile not found");

  if (principal.kind === "member") {
    if (profileRow.accountId !== principal.accountId) {
      throw new NotFoundError("Profile not found");
    }
  } else if (principal.kind === "staff") {
    const caseRow = profileRow.currentCaseId
      ? await cols.cases.findOne(
          { id: profileRow.currentCaseId },
          { projection: { assignedDeskId: 1, assignedMatchmakerId: 1 } },
        )
      : null;
    assertStaffPermission(principal, "P12", {
      assignedDeskId: caseRow?.assignedDeskId,
      assignedMatchmakerId: caseRow?.assignedMatchmakerId,
    });
  } else {
    throw new ForbiddenError("Authentication required");
  }

  return cols.consentRecords.findAll(
    { profileId },
    {
      sort: { createdAt: -1 },
      projection: {
        _id: 0,
        id: 1,
        consentType: 1,
        scopeRef: 1,
        status: 1,
        givenBy: 1,
        method: 1,
        calledDifferentNumber: 1,
        noticeVersion: 1,
        purposeCode: 1,
        createdAt: 1,
      },
    },
  );
}
