import type { Db } from "mongodb";
import { asBuffer, getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import { decryptField, generateId } from "@/services/crypto";
import { writeAuditInTx } from "./audit";
import { enqueueNotificationInTx } from "./notifications";
import { assertStaffPermission } from "./permissions";
import { getPublicLookups } from "./publicSite";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  type MemberPrincipal,
  type StaffPrincipal,
} from "./types";
import { signFileAccessUrl } from "@/services/uploadPipeline";

export interface PublicMatchProfileCard {
  profileId: string;
  refCode: string;
  displayName: string;
  gender: string;
  ageYears: number;
  heightCm: number | null;
  maritalStatus: string;
  religionLabel: string | null;
  casteLabel: string | null;
  motherTongueLabel: string | null;
  currentCity: string | null;
  educationSummary: string | null;
  college: string | null;
  occupationSummary: string | null;
  designation: string | null;
  employer: string | null;
  hobbies: string | null;
  personality: string | null;
  lifestyle: string | null;
  familyValues: string | null;
  fatherOccupation: string | null;
  motherOccupation: string | null;
  siblings: string | null;
  nativePlace: string | null;
  photoUrl: string | null;
  photoUrls: string[];
}

export interface MemberMatchRequestItem {
  requestId: string;
  fromProfileId: string;
  toProfileId: string;
  actionType: "like" | "accept";
  status: string;
  createdAt: number;
  otherProfile: PublicMatchProfileCard;
}

export interface AdminMatchRequestRow {
  requestId: string;
  fromProfileId: string;
  fromRefCode: string;
  fromName: string;
  toProfileId: string;
  toRefCode: string;
  toName: string;
  actionType: "like" | "accept";
  status: string;
  createdAt: number;
  sentAt: number | null;
}

function calcAgeYears(dobIso: string): number {
  const dob = new Date(dobIso);
  if (Number.isNaN(dob.getTime())) return 0;
  return Math.max(18, Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000)));
}

async function hydrateMatchCards(
  db: Db,
  profileRows: Array<{
    id: string;
    subjectName: string;
    gender: string;
    dobEnc: unknown;
    maritalStatus: string;
    heightCm: number | null;
    religionId?: string | null;
    casteId?: string | null;
    denominationId?: string | null;
    communityOther?: string | null;
    motherTongueId: string | null;
    cityId: string | null;
    stateId: string;
    educationSummary: string | null;
    occupationSummary: string | null;
    currentCaseId: string | null;
  }>,
  viewerSessionId: string,
  now: number,
  preloadedLookupMap?: Map<string, string>,
): Promise<Map<string, PublicMatchProfileCard>> {
  if (profileRows.length === 0) return new Map();

  const cols = getCollections(db);
  const pIds = profileRows.map((p) => p.id);
  const cIds = profileRows.map((p) => p.currentCaseId).filter((x): x is string => Boolean(x));

  const [biodataDocs, photoDocs, caseDocs, lookupDocs] = await Promise.all([
    cols.profileBiodata.findAll({ profileId: { $in: pIds } }),
    cols.photos.findAll(
      { profileId: { $in: pIds }, moderationStatus: { $ne: "rejected" }, deletedAt: null },
      { sort: { isPrimary: -1, sortOrder: 1 } },
    ),
    cIds.length > 0
      ? cols.cases.findAll({ id: { $in: cIds } }, { projection: { id: 1, refCode: 1 } })
      : Promise.resolve([]),
    preloadedLookupMap
      ? Promise.resolve([])
      : cols.lookupItems.findAll({
          listKey: { $in: ["religion", "caste", "denomination", "mother_tongue", "city", "state"] },
        }),
  ]);

  const bioMap = new Map(biodataDocs.map((b) => [b.profileId, b]));
  const caseRefMap = new Map(caseDocs.map((c) => [c.id, c.refCode]));
  const lookupMap = preloadedLookupMap ?? new Map(lookupDocs.map((l) => [l.id, l.labelEn]));
  const photoIdsByProfile = new Map<string, string[]>();
  for (const ph of photoDocs) {
    const arr = photoIdsByProfile.get(ph.profileId) ?? [];
    arr.push(ph.id);
    photoIdsByProfile.set(ph.profileId, arr);
  }

  const out = new Map<string, PublicMatchProfileCard>();
  for (const p of profileRows) {
    const dobIso = decryptField("profiles", "dob_enc", p.id, asBuffer(p.dobEnc as Buffer));
    const bio = bioMap.get(p.id) as
      | (typeof biodataDocs[number] & { currentCity?: string | null })
      | undefined;

    let familyJson: Record<string, string> = {};
    if (bio?.familyEnc) {
      try {
        familyJson = JSON.parse(
          decryptField("profile_biodata", "family_enc", p.id, asBuffer(bio.familyEnc)),
        ) as Record<string, string>;
      } catch {
        familyJson = {};
      }
    }

    const photoIds = photoIdsByProfile.get(p.id) ?? [];
    const photoUrls = photoIds.map(
      (pid) => signFileAccessUrl(pid, viewerSessionId, "webp", 600, now).url,
    );
    const cityLabel =
      bio?.currentCity ||
      (p.cityId ? lookupMap.get(p.cityId) : null) ||
      lookupMap.get(p.stateId) ||
      null;

    out.set(p.id, {
      profileId: p.id,
      refCode: (p.currentCaseId ? caseRefMap.get(p.currentCaseId) : null) ?? p.id.slice(0, 8),
      displayName: bio?.fullName || p.subjectName,
      gender: p.gender,
      ageYears: calcAgeYears(dobIso),
      heightCm: p.heightCm ?? null,
      maritalStatus: p.maritalStatus,
      religionLabel: p.religionId ? (lookupMap.get(p.religionId) ?? null) : null,
      casteLabel:
        (p.casteId ? lookupMap.get(p.casteId) : null) ??
        (p.denominationId ? lookupMap.get(p.denominationId) : null) ??
        p.communityOther ??
        null,
      motherTongueLabel: p.motherTongueId ? (lookupMap.get(p.motherTongueId) ?? null) : null,
      currentCity: cityLabel,
      educationSummary: p.educationSummary ?? null,
      college: bio?.institution ?? null,
      occupationSummary: p.occupationSummary ?? null,
      designation: bio?.designation ?? null,
      employer: bio?.employer ?? null,
      hobbies: bio?.hobbies ?? null,
      personality: familyJson.personality ?? null,
      lifestyle: familyJson.lifestyle ?? null,
      familyValues: familyJson.familyValues ?? null,
      fatherOccupation: familyJson.fatherOccupation ?? null,
      motherOccupation: familyJson.motherOccupation ?? null,
      siblings: familyJson.siblings ?? null,
      nativePlace: familyJson.nativePlace ?? null,
      photoUrl: photoUrls[0] ?? null,
      photoUrls,
    });
  }
  return out;
}

export async function listFindMatchesForMember(
  principal: MemberPrincipal,
  caseId: string,
  options: {
    now?: number;
    db?: Db;
    preloadedCase?: { id: string; profileId: string; state: string };
    preloadedProfile?: { id: string; gender: string; isMatchable: number };
    preloadedLookupMap?: Map<string, string>;
  } = {},
): Promise<{
  isApproved: boolean;
  eligibleProfiles: PublicMatchProfileCard[];
  incomingRequests: MemberMatchRequestItem[];
  sentRequests: Array<{ requestId: string; toProfileId: string; actionType: string; status: string }>;
  shortlistedIds: string[];
  profileViews: Array<{ viewerProfileId: string; viewedAt: number; profile: PublicMatchProfileCard }>;
}> {
  if (principal.kind !== "member") throw new ForbiddenError("Member authentication required");
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = options.now ?? Date.now();

  let caseRow = options.preloadedCase ?? null;
  let myProfile = options.preloadedProfile ?? null;
  let preloadedLookupMap = options.preloadedLookupMap;

  if (!caseRow || !myProfile || (!preloadedLookupMap && !options.db)) {
    const [fetchedCase, fetchedProfileByCase, cachedLookups] = await Promise.all([
      caseRow ? Promise.resolve(caseRow) : cols.cases.findOne({ id: caseId, accountId: principal.accountId }),
      myProfile
        ? Promise.resolve(myProfile)
        : cols.profiles.findOne({
            currentCaseId: caseId,
            accountId: principal.accountId,
            deletedAt: null,
          }),
      !preloadedLookupMap && !options.db ? getPublicLookups(principal) : Promise.resolve(null),
    ]);
    caseRow = fetchedCase;
    myProfile =
      fetchedProfileByCase ??
      (caseRow ? await cols.profiles.findOne({ id: caseRow.profileId, deletedAt: null }) : null);
    if (cachedLookups) {
      preloadedLookupMap = new Map();
      for (const items of Object.values(cachedLookups)) {
        for (const item of items) preloadedLookupMap.set(item.id, item.labelEn);
      }
    }
  }

  if (!caseRow) throw new NotFoundError("Case not found");
  if (!myProfile) throw new NotFoundError("Profile not found");

  const isApproved = Boolean(
    myProfile.isMatchable === 1 ||
      ["Active", "MatchSuggested", "MemberInterested", "BothConsented"].includes(caseRow.state),
  );
  if (!isApproved) {
    return {
      isApproved: false,
      eligibleProfiles: [],
      incomingRequests: [],
      sentRequests: [],
      shortlistedIds: [],
      profileViews: [],
    };
  }

  const targetGender = myProfile.gender === "male" ? "female" : "male";
  const [eligibleRows, outgoingDocs, incomingDocs, shortlistDocs, viewDocs] = await Promise.all([
    cols.profiles.findAll({
      gender: targetGender,
      isMatchable: 1,
      pausedAt: null,
      deletedAt: null,
      id: { $ne: myProfile.id },
    }),
    cols.suggestions.findAll({
      $or: [
        { profileId: myProfile.id, actionType: { $in: ["like", "accept"] } },
        { candidateProfileId: myProfile.id, status: "mutual_acceptance" },
      ],
    } as never),
    cols.suggestions.findAll({
      candidateProfileId: myProfile.id,
      status: { $in: ["requested", "notified", "pending", "mutual_acceptance"] },
    }),
    cols.profileShortlists.findAll({ profileId: myProfile.id }),
    cols.profileViews.findAll(
      { targetProfileId: myProfile.id },
      { sort: { viewedAt: -1 }, limit: 50 },
    ),
  ]);

  const knownIds = new Set(eligibleRows.map((e) => e.id));
  const extraIds = Array.from(
    new Set([
      ...incomingDocs.map((d) => d.profileId),
      ...viewDocs.map((v) => v.viewerProfileId),
    ]),
  ).filter((pid) => !knownIds.has(pid));

  const extraProfiles =
    extraIds.length > 0
      ? await cols.profiles.findAll({ id: { $in: extraIds }, isMatchable: 1, deletedAt: null })
      : [];

  const allProfiles = [...eligibleRows, ...extraProfiles];
  const cardMap = await hydrateMatchCards(
    db,
    allProfiles,
    principal.sessionId,
    now,
    preloadedLookupMap,
  );

  const sentRequests = outgoingDocs
    .map((d) => {
      const ext = d as typeof d & { actionType?: "like" | "accept" };
      if (!ext.actionType && d.status !== "mutual_acceptance") return null;
      const otherPid = d.profileId === myProfile.id ? d.candidateProfileId : d.profileId;
      return {
        requestId: d.id,
        toProfileId: otherPid,
        actionType: ext.actionType ?? "like",
        status: d.status,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const incomingRequests: MemberMatchRequestItem[] = [];
  for (const d of incomingDocs) {
    const ext = d as typeof d & { actionType?: "like" | "accept" };
    const card = cardMap.get(d.profileId);
    if (!card) continue;
    incomingRequests.push({
      requestId: d.id,
      fromProfileId: d.profileId,
      toProfileId: d.candidateProfileId,
      actionType: ext.actionType ?? "like",
      status: d.status,
      createdAt: d.createdAt,
      otherProfile: card,
    });
  }

  const eligibleIdSet = new Set(eligibleRows.map((r) => r.id));
  const shortlistedIds = shortlistDocs
    .map((s) => s.targetProfileId)
    .filter((id) => eligibleIdSet.has(id));

  const profileViews = viewDocs
    .map((v) => {
      const profile = cardMap.get(v.viewerProfileId);
      if (!profile) return null;
      return {
        viewerProfileId: v.viewerProfileId,
        viewedAt: v.viewedAt,
        profile,
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  return {
    isApproved: true,
    eligibleProfiles: eligibleRows
      .map((r) => cardMap.get(r.id))
      .filter((x): x is PublicMatchProfileCard => Boolean(x)),
    incomingRequests,
    sentRequests,
    shortlistedIds,
    profileViews,
  };
}

export async function toggleMemberShortlist(
  principal: MemberPrincipal,
  input: { caseId: string; targetProfileId: string; now?: number; db?: Db },
): Promise<{ shortlisted: boolean }> {
  if (principal.kind !== "member") throw new ForbiddenError("Member authentication required");
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const caseRow = await cols.cases.findOne({ id: input.caseId, accountId: principal.accountId });
  if (!caseRow) throw new NotFoundError("Case not found");

  const existing = await cols.profileShortlists.findOne({
    profileId: caseRow.profileId,
    targetProfileId: input.targetProfileId,
  });
  if (existing) {
    await cols.profileShortlists.deleteOne({ id: existing.id });
    return { shortlisted: false };
  }

  const targetProfile = await cols.profiles.findOne({
    id: input.targetProfileId,
    isMatchable: 1,
    deletedAt: null,
  });
  if (!targetProfile) throw new NotFoundError("Target profile is not available");

  const id = generateId();
  await cols.profileShortlists.insertOne({
    _id: id,
    id,
    accountId: principal.accountId,
    profileId: caseRow.profileId,
    targetProfileId: input.targetProfileId,
    createdAt: now,
  });
  return { shortlisted: true };
}

export async function recordMemberProfileView(
  principal: MemberPrincipal,
  input: { caseId: string; targetProfileId: string; now?: number; db?: Db },
): Promise<{ recorded: boolean }> {
  if (principal.kind !== "member") throw new ForbiddenError("Member authentication required");
  const db = input.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const caseRow = await cols.cases.findOne({ id: input.caseId, accountId: principal.accountId });
  if (!caseRow) return { recorded: false };
  if (caseRow.profileId === input.targetProfileId) return { recorded: false };

  const targetProfile = await cols.profiles.findOne(
    { id: input.targetProfileId, deletedAt: null },
    { projection: { id: 1, accountId: 1 } },
  );
  if (!targetProfile || targetProfile.accountId === principal.accountId) {
    return { recorded: false };
  }

  const existing = await cols.profileViews.findOne({
    viewerProfileId: caseRow.profileId,
    targetProfileId: targetProfile.id,
  });
  if (existing) {
    await cols.profileViews.updateOne({ id: existing.id }, { $set: { viewedAt: now } });
  } else {
    const id = generateId();
    await cols.profileViews.insertOne({
      _id: id,
      id,
      viewerAccountId: principal.accountId,
      viewerProfileId: caseRow.profileId,
      targetAccountId: targetProfile.accountId,
      targetProfileId: targetProfile.id,
      viewedAt: now,
    });
  }
  return { recorded: true };
}

async function autoRejectCompetingRequestsInTx(
  principal: MemberPrincipal,
  txDb: Db,
  params: {
    winningRequestId: string;
    profileAId: string;
    profileBId: string;
    now: number;
  },
): Promise<void> {
  const txCols = getCollections(txDb);
  const competing = await txCols.suggestions.findAll({
    id: { $ne: params.winningRequestId },
    status: { $in: ["requested", "notified", "pending", "proposed", "sent"] },
    $or: [
      { profileId: { $in: [params.profileAId, params.profileBId] } },
      { candidateProfileId: { $in: [params.profileAId, params.profileBId] } },
    ],
  });
  if (competing.length === 0) return;

  const competingIds = competing.map((c) => c.id);
  await txCols.suggestions.updateMany(
    { id: { $in: competingIds } },
    {
      $set: {
        status: "rejected",
        memberResponse: "rejected",
        memberRespondedAt: params.now,
        respondedAt: params.now,
      },
    },
  );

  // Notify third-party senders whose pending requests were automatically closed
  const notifyProfileIds = Array.from(
    new Set(
      competing
        .flatMap((c) => [c.profileId, c.candidateProfileId])
        .filter((pid) => pid !== params.profileAId && pid !== params.profileBId),
    ),
  );
  if (notifyProfileIds.length > 0) {
    const otherProfiles = await txCols.profiles.findAll(
      { id: { $in: notifyProfileIds } },
      { projection: { accountId: 1 } },
    );
    const notifiedAccounts = new Set<string>();
    for (const op of otherProfiles) {
      if (notifiedAccounts.has(op.accountId)) continue;
      notifiedAccounts.add(op.accountId);
      await enqueueNotificationInTx(principal, txDb, {
        accountId: op.accountId,
        templateKey: "match_closed_other_matched",
        channel: "in_app",
        vars: { ref: "Match request closed" },
        now: params.now,
      });
    }
  }
}

export async function submitMemberMatchRequest(
  principal: MemberPrincipal,
  input: {
    caseId: string;
    targetProfileId: string;
    actionType: "like" | "accept";
    now?: number;
    db?: Db;
  },
): Promise<{ requestId: string; status: string }> {
  if (principal.kind !== "member") throw new ForbiddenError("Member authentication required");
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const caseRow = await txCols.cases.findOne({ id: input.caseId, accountId: principal.accountId });
    if (!caseRow) throw new NotFoundError("Case not found");

    const targetProfile = await txCols.profiles.findOne({
      id: input.targetProfileId,
      isMatchable: 1,
      deletedAt: null,
    });
    if (!targetProfile) throw new NotFoundError("Target profile is not available");

    const existingMutual = await txCols.suggestions.findOne({
      status: "mutual_acceptance",
      $or: [
        { profileId: caseRow.profileId, candidateProfileId: input.targetProfileId },
        { profileId: input.targetProfileId, candidateProfileId: caseRow.profileId },
      ],
    });
    if (existingMutual) {
      return { requestId: existingMutual.id, status: "mutual_acceptance" };
    }

    // If the other user already liked this user, liking back automatically creates a Mutual Match!
    const reverseOpen = await txCols.suggestions.findOne({
      profileId: input.targetProfileId,
      candidateProfileId: caseRow.profileId,
      status: { $in: ["requested", "notified", "pending"] },
    });
    if (reverseOpen) {
      await txCols.suggestions.updateOne(
        { id: reverseOpen.id },
        {
          $set: {
            status: "mutual_acceptance",
            memberResponse: "accepted",
            memberRespondedAt: now,
            respondedAt: now,
          },
        },
      );
      const existingIntro = await txCols.introductions.findOne({
        $or: [
          { aProfileId: input.targetProfileId, bProfileId: caseRow.profileId },
          { aProfileId: caseRow.profileId, bProfileId: input.targetProfileId },
        ],
      });
      if (!existingIntro && targetProfile.currentCaseId) {
        const introId = generateId();
        await txCols.introductions.insertOne({
          _id: introId,
          id: introId,
          suggestionId: reverseOpen.id,
          aCaseId: targetProfile.currentCaseId,
          aProfileId: targetProfile.id,
          bCaseId: caseRow.id,
          bProfileId: caseRow.profileId,
          pairKey: [targetProfile.id, caseRow.profileId].sort().join("::"),
          state: "consented",
          aConsentId: null,
          bConsentId: null,
          detailsSharedAt: null,
          sharedBy: null,
          closeReason: null,
          createdAt: now,
          updatedAt: now,
          closedAt: null,
        });
      }
      await autoRejectCompetingRequestsInTx(principal, txDb, {
        winningRequestId: reverseOpen.id,
        profileAId: targetProfile.id,
        profileBId: caseRow.profileId,
        now,
      });
      await enqueueNotificationInTx(principal, txDb, {
        accountId: targetProfile.accountId,
        templateKey: "match_mutual",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
      await enqueueNotificationInTx(principal, txDb, {
        accountId: principal.accountId,
        templateKey: "match_mutual",
        channel: "in_app",
        vars: { ref: caseRow.refCode },
        now,
      });
      return { requestId: reverseOpen.id, status: "mutual_acceptance" };
    }

    const existing = await txCols.suggestions.findOne({
      profileId: caseRow.profileId,
      candidateProfileId: input.targetProfileId,
    });
    if (existing) {
      const nextStatus = existing.status === "rejected" ? "requested" : existing.status;
      await txCols.suggestions.updateOne(
        { id: existing.id },
        {
          $set: {
            candidateCaseId: targetProfile.currentCaseId ?? "",
            actionType: input.actionType,
            status: nextStatus,
            memberResponse: input.actionType,
            memberRespondedAt: now,
            respondedAt: now,
          },
        },
      );
      return { requestId: existing.id, status: nextStatus };
    }

    const reqId = generateId();
    await txCols.suggestions.insertOne({
      _id: reqId,
      id: reqId,
      caseId: caseRow.id,
      profileId: caseRow.profileId,
      candidateProfileId: input.targetProfileId,
      candidateCaseId: targetProfile.currentCaseId ?? "",
      score: 100,
      scoreBreakdown: "{}",
      algorithmVersion: "member_like",
      status: "requested",
      actionType: input.actionType,
      approvedBy: null,
      sentBy: null,
      sentAt: now,
      respondedAt: now,
      memberResponse: input.actionType,
      memberRespondedAt: now,
      createdAt: now,
    } as never);

    await enqueueNotificationInTx(principal, txDb, {
      accountId: targetProfile.accountId,
      templateKey: "match_interest",
      channel: "in_app",
      vars: { ref: caseRow.refCode },
      now,
    });

    const alertId = generateId();
    await txCols.staffAlerts.insertOne({
      _id: alertId,
      id: alertId,
      kind: "match_request",
      targetRole: "admin",
      caseId: caseRow.id,
      staffUserId: null,
      createdAt: now,
      acknowledgedBy: null,
      acknowledgedAt: null,
    });

    await writeAuditInTx(principal, txDb, {
      action: "member.match_request_sent",
      entityType: "suggestion",
      entityId: reqId,
      caseId: caseRow.id,
      outcome: "success",
      metadata: { targetProfileId: input.targetProfileId, actionType: input.actionType },
    });

    return { requestId: reqId, status: "requested" };
  }, db);
}

export async function respondToIncomingMatchRequest(
  principal: MemberPrincipal,
  input: {
    requestId: string;
    decision: "accept" | "reject" | "pending";
    now?: number;
    db?: Db;
  },
): Promise<{ status: string; mutualAcceptance: boolean }> {
  if (principal.kind !== "member") throw new ForbiddenError("Member authentication required");
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const reqDoc = await txCols.suggestions.findOne({ id: input.requestId });
    if (!reqDoc) throw new NotFoundError("Match request not found");

    const myProfile = await txCols.profiles.findOne({
      id: reqDoc.candidateProfileId,
      accountId: principal.accountId,
      deletedAt: null,
    });
    if (!myProfile) throw new NotFoundError("Match request not found");

    const fromProfile = await txCols.profiles.findOne({ id: reqDoc.profileId });
    if (!fromProfile) throw new NotFoundError("Sender profile not found");

    if (input.decision === "pending") {
      await txCols.suggestions.updateOne({ id: reqDoc.id }, { $set: { status: "pending" } });
      return { status: "pending", mutualAcceptance: false };
    }

    if (input.decision === "reject") {
      await txCols.suggestions.updateOne(
        { id: reqDoc.id },
        { $set: { status: "rejected", memberResponse: "rejected", memberRespondedAt: now } },
      );
      await enqueueNotificationInTx(principal, txDb, {
        accountId: fromProfile.accountId,
        templateKey: "match_declined",
        channel: "in_app",
        vars: { ref: "Your match interest was declined by the other family." },
        now,
      });
      return { status: "rejected", mutualAcceptance: false };
    }

    // Accepted by User B -> mutual acceptance!
    await txCols.suggestions.updateOne(
      { id: reqDoc.id },
      {
        $set: {
          status: "mutual_acceptance",
          memberResponse: "accepted",
          memberRespondedAt: now,
        },
      },
    );

    const existingIntro = await txCols.introductions.findOne({
      $or: [
        { aProfileId: reqDoc.profileId, bProfileId: reqDoc.candidateProfileId },
        { aProfileId: reqDoc.candidateProfileId, bProfileId: reqDoc.profileId },
      ],
    });
    if (!existingIntro && fromProfile.currentCaseId && myProfile.currentCaseId) {
      const introId = generateId();
      await txCols.introductions.insertOne({
        _id: introId,
        id: introId,
        suggestionId: reqDoc.id,
        aCaseId: fromProfile.currentCaseId,
        aProfileId: fromProfile.id,
        bCaseId: myProfile.currentCaseId,
        bProfileId: myProfile.id,
        pairKey: [fromProfile.id, myProfile.id].sort().join("::"),
        state: "consented",
        aConsentId: null,
        bConsentId: null,
        detailsSharedAt: null,
        sharedBy: null,
        closeReason: null,
        createdAt: now,
        updatedAt: now,
        closedAt: null,
      });
    }

    await autoRejectCompetingRequestsInTx(principal, txDb, {
      winningRequestId: reqDoc.id,
      profileAId: fromProfile.id,
      profileBId: myProfile.id,
      now,
    });

    const alertId = generateId();
    await txCols.staffAlerts.insertOne({
      _id: alertId,
      id: alertId,
      kind: "mutual_acceptance",
      targetRole: "admin",
      caseId: fromProfile.currentCaseId ?? null,
      staffUserId: null,
      createdAt: now,
      acknowledgedBy: null,
      acknowledgedAt: null,
    });

    await enqueueNotificationInTx(principal, txDb, {
      accountId: fromProfile.accountId,
      templateKey: "match_mutual",
      channel: "in_app",
      vars: { ref: "Mutual Match" },
      now,
    });
    await enqueueNotificationInTx(principal, txDb, {
      accountId: myProfile.accountId,
      templateKey: "match_mutual",
      channel: "in_app",
      vars: { ref: "Mutual Match" },
      now,
    });

    return { status: "mutual_acceptance", mutualAcceptance: true };
  }, db);
}

export async function listAdminMatchRequests(
  principal: StaffPrincipal,
  options: { db?: Db } = {},
): Promise<AdminMatchRequestRow[]> {
  assertStaffPermission(principal, "P03");
  const db = options.db ?? (await getDbConnection()).db;
  const cols = getCollections(db);

  const reqs = await cols.suggestions.findAll(
    { actionType: { $in: ["like", "accept"] } } as never,
    { sort: { createdAt: -1 } },
  );
  if (reqs.length === 0) return [];

  const profileIds = Array.from(
    new Set(reqs.flatMap((r) => [r.profileId, r.candidateProfileId])),
  );
  const profiles = await cols.profiles.findAll({ id: { $in: profileIds } });
  const caseIds = profiles.map((p) => p.currentCaseId).filter((x): x is string => Boolean(x));
  const cases = caseIds.length > 0 ? await cols.cases.findAll({ id: { $in: caseIds } }) : [];

  const pMap = new Map(profiles.map((p) => [p.id, p]));
  const cMap = new Map(cases.map((c) => [c.id, c.refCode]));

  return reqs.map((r) => {
    const ext = r as typeof r & { actionType?: "like" | "accept" };
    const fromP = pMap.get(r.profileId);
    const toP = pMap.get(r.candidateProfileId);
    return {
      requestId: r.id,
      fromProfileId: r.profileId,
      fromRefCode: (fromP?.currentCaseId ? cMap.get(fromP.currentCaseId) : null) ?? r.profileId.slice(0, 8),
      fromName: fromP?.subjectName ?? "Member",
      toProfileId: r.candidateProfileId,
      toRefCode: (toP?.currentCaseId ? cMap.get(toP.currentCaseId) : null) ?? r.candidateProfileId.slice(0, 8),
      toName: toP?.subjectName ?? "Member",
      actionType: ext.actionType ?? "like",
      status: r.status,
      createdAt: r.createdAt,
      sentAt: r.sentAt,
    };
  });
}

export async function adminSendInterestNotification(
  principal: StaffPrincipal,
  requestId: string,
  options: { now?: number; db?: Db } = {},
): Promise<{ status: string }> {
  assertStaffPermission(principal, "P03");
  const db = options.db ?? (await getDbConnection()).db;
  const now = options.now ?? Date.now();

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const reqDoc = await txCols.suggestions.findOne({ id: requestId });
    if (!reqDoc) throw new NotFoundError("Match request not found");

    const toProfile = await txCols.profiles.findOne({ id: reqDoc.candidateProfileId });
    if (!toProfile) throw new NotFoundError("Target profile not found");

    if (reqDoc.status === "requested") {
      await txCols.suggestions.updateOne(
        { id: reqDoc.id },
        { $set: { status: "notified", sentBy: principal.staffId, sentAt: now } },
      );
    }

    await enqueueNotificationInTx(principal, txDb, {
      accountId: toProfile.accountId,
      templateKey: "stage2_unlocked",
      channel: "in_app",
      vars: {
        ref: "Someone is interested in your profile! Open Find Matches to view details and respond.",
      },
      now,
    });

    await writeAuditInTx(principal, txDb, {
      action: "admin.interest_notification_sent",
      entityType: "suggestion",
      entityId: reqDoc.id,
      caseId: reqDoc.caseId,
      outcome: "success",
    });

    return { status: "notified" };
  }, db);
}
