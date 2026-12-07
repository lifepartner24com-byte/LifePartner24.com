import type { Db, GridFSBucket } from "mongodb";
import { getDbConnection, withTransaction } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { AvScanner } from "@/services/avScanner";
import { generateId } from "@/services/crypto";
import {
  deleteStoredFile,
  hammingDistanceBands,
  processDocumentPdfUpload,
  processPhotoUpload,
  readAndDecryptFile,
  verifyFileAccessSignature,
} from "@/services/uploadPipeline";
import { writeAuditInTx } from "./audit";
import { assertStaffPermission } from "./permissions";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
  type MemberPrincipal,
  type Principal,
  type StaffPrincipal,
} from "./types";

export async function uploadMemberPhoto(
  principal: MemberPrincipal,
  input: {
    profileId: string;
    fileBuffer: Buffer;
    rightsDeclared: boolean;
    filesDir?: string;
    gridFs?: GridFSBucket;
    now?: number;
    db?: Db;
  },
): Promise<{ photoId: string; duplicateDetected: boolean }> {
  if (principal.kind !== "member") {
    throw new ForbiddenError("Member authentication required");
  }
  if (!input.rightsDeclared) {
    throw new ValidationError(
      "You must confirm the rights declaration before uploading a photo",
    );
  }
  const conn = input.db && (input.filesDir || input.gridFs) ? null : await getDbConnection();
  const db = input.db ?? conn!.db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const profileRow = await cols.profiles.findOne({
    id: input.profileId,
    accountId: principal.accountId,
    deletedAt: null,
  });
  const caseRow = profileRow?.currentCaseId
    ? await cols.cases.findOne(
        { id: profileRow.currentCaseId },
        { projection: { state: 1 } },
      )
    : null;

  if (!profileRow || !caseRow) throw new NotFoundError("Profile not found");
  if (caseRow.state !== "Stage2Open") {
    throw new ConflictError("Photos can only be uploaded when Stage 2 is open");
  }

  const existingPhotoCount = await cols.photos.countDocuments({
    profileId: input.profileId,
    deletedAt: null,
  });
  if (existingPhotoCount >= 6) {
    throw new ValidationError("Maximum 6 photos allowed per profile");
  }

  let processed;
  try {
    processed = await processPhotoUpload(input.fileBuffer, {
      filesDir: input.filesDir,
      gridFs: input.gridFs ?? conn?.gridFs,
    });
  } catch (err) {
    throw new ValidationError(
      err instanceof Error ? err.message : "Invalid photo upload",
    );
  }

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const photoId = generateId();
    const variantsPayload = JSON.stringify({
      webp: {
        fileKey: processed.variants.webp.fileKey,
        wrappedDekHex: processed.variants.webp.wrappedDek.toString("hex"),
      },
      avif: {
        fileKey: processed.variants.avif.fileKey,
        wrappedDekHex: processed.variants.avif.wrappedDek.toString("hex"),
      },
    });

    await txCols.photos.insertOne({
      _id: photoId,
      id: photoId,
      profileId: input.profileId,
      fileKey: processed.primaryFileKey,
      wrappedDek: processed.primaryWrappedDek,
      sha256: processed.sha256,
      phash: processed.phash53,
      width: processed.width,
      height: processed.height,
      bytes: processed.variants.webp.bytes,
      mime: "image/webp",
      variants: variantsPayload,
      sortOrder: existingPhotoCount,
      isPrimary: existingPhotoCount === 0 ? 1 : 0,
      moderationStatus: "pending",
      moderatedBy: null,
      moderatedAt: null,
      rejectionReason: null,
      rightsDeclaredAt: now,
      createdAt: now,
      deletedAt: null,
    });

    await txCols.photoHashBands.insertMany(
      [0, 1, 2, 3].map((band) => ({
        _id: `${band}:${processed.bands[band]!}:${photoId}`,
        photoId,
        band,
        value: processed.bands[band]!,
      })),
    );

    let duplicateDetected = false;
    const dupProfileIds = new Set<string>();

    const exactMatches = await txCols.photos.findAll(
      {
        sha256: processed.sha256,
        profileId: { $ne: input.profileId },
        deletedAt: null,
      },
      { projection: { profileId: 1 } },
    );
    for (const m of exactMatches) dupProfileIds.add(m.profileId);

    const bandHits = await txCols.photoHashBands.findAll({
      photoId: { $ne: photoId },
      $or: [0, 1, 2, 3].map((band) => ({ band, value: processed.bands[band]! })),
    });
    const bandCandidateIds = [...new Set(bandHits.map((h) => h.photoId))];

    if (bandCandidateIds.length > 0) {
      const candPhotos = await txCols.photos.findAll(
        {
          id: { $in: bandCandidateIds },
          profileId: { $ne: input.profileId },
          deletedAt: null,
        },
        { projection: { id: 1, profileId: 1 } },
      );
      const activeCandPhotoMap = new Map(candPhotos.map((p) => [p.id, p.profileId]));
      const activeCandIds = candPhotos.map((p) => p.id);

      if (activeCandIds.length > 0) {
        const allBands = await txCols.photoHashBands.findAll({
          photoId: { $in: activeCandIds },
        });
        const byPhoto = new Map<
          string,
          { profileId: string; bands: [number, number, number, number] }
        >();
        for (const r of allBands) {
          const pId = activeCandPhotoMap.get(r.photoId);
          if (!pId) continue;
          let entry = byPhoto.get(r.photoId);
          if (!entry) {
            entry = { profileId: pId, bands: [0, 0, 0, 0] };
            byPhoto.set(r.photoId, entry);
          }
          entry.bands[r.band] = r.value;
        }
        for (const entry of byPhoto.values()) {
          if (hammingDistanceBands(processed.bands, entry.bands) <= 3) {
            dupProfileIds.add(entry.profileId);
          }
        }
      }
    }

    for (const otherId of dupProfileIds) {
      duplicateDetected = true;
      const dfId = generateId();
      await txCols.duplicateFlags.updateOne(
        { profileId: input.profileId, otherProfileId: otherId, kind: "photo" },
        {
          $setOnInsert: {
            _id: dfId,
            id: dfId,
            profileId: input.profileId,
            otherProfileId: otherId,
            kind: "photo",
            distance: null,
            status: "open",
            reviewedBy: null,
            createdAt: now,
          },
        },
        { upsert: true },
      );
    }

    await writeAuditInTx(principal, txDb, {
      action: "upload.photo",
      entityType: "photo",
      entityId: photoId,
      outcome: "success",
      metadata: { duplicateDetected },
    });

    return { photoId, duplicateDetected };
  }, db);
}

export async function uploadMemberDocument(
  principal: MemberPrincipal,
  input: {
    profileId: string;
    kind: "biodata_pdf" | "horoscope";
    fileBuffer: Buffer;
    rightsDeclared: boolean;
    avScanner: AvScanner;
    filesDir?: string;
    gridFs?: GridFSBucket;
    now?: number;
    db?: Db;
  },
): Promise<{ documentId: string; pageCount: number }> {
  if (principal.kind !== "member") {
    throw new ForbiddenError("Member authentication required");
  }
  if (!input.rightsDeclared) {
    throw new ValidationError("Upload rights declaration must be accepted");
  }
  const conn = input.db && (input.filesDir || input.gridFs) ? null : await getDbConnection();
  const db = input.db ?? conn!.db;
  const cols = getCollections(db);
  const now = input.now ?? Date.now();

  const profileRow = await cols.profiles.findOne({
    id: input.profileId,
    accountId: principal.accountId,
    deletedAt: null,
  });
  const caseRow = profileRow?.currentCaseId
    ? await cols.cases.findOne(
        { id: profileRow.currentCaseId },
        { projection: { state: 1 } },
      )
    : null;
  if (!profileRow || !caseRow) throw new NotFoundError("Profile not found");
  if (caseRow.state !== "Stage2Open") {
    throw new ConflictError("Documents can only be uploaded when Stage 2 is open");
  }

  let cdr;
  try {
    cdr = await processDocumentPdfUpload(input.fileBuffer, input.avScanner, {
      filesDir: input.filesDir,
      gridFs: input.gridFs ?? conn?.gridFs,
    });
  } catch (err) {
    await writeAuditInTx(principal, db, {
      action: "upload.document_rejected",
      entityType: "profile",
      entityId: input.profileId,
      outcome: "failure",
    });
    throw new ValidationError(
      err instanceof Error ? err.message : "Invalid PDF upload",
    );
  }

  return withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const documentId = generateId();
    const pagesPayload = JSON.stringify(
      cdr.pages.map((p) => ({
        page: p.page,
        fileKey: p.fileKey,
        wrappedDekHex: p.wrappedDek.toString("hex"),
        width: p.width,
        height: p.height,
      })),
    );

    await txCols.documents.insertOne({
      _id: documentId,
      id: documentId,
      profileId: input.profileId,
      kind: input.kind,
      fileKey: cdr.primaryFileKey,
      wrappedDek: cdr.primaryWrappedDek,
      originalSha256: cdr.originalSha256,
      pageCount: cdr.pageCount,
      pagesJson: pagesPayload,
      avStatus: "clean",
      avEngine: cdr.avEngine,
      moderationStatus: "pending",
      moderatedBy: null,
      moderatedAt: null,
      rejectionReason: null,
      rightsDeclaredAt: now,
      createdAt: now,
      deletedAt: null,
    });

    await writeAuditInTx(principal, txDb, {
      action: "upload.document_cdr_clean",
      entityType: "document",
      entityId: documentId,
      outcome: "success",
      metadata: { pageCount: cdr.pageCount, kind: input.kind },
    });

    return { documentId, pageCount: cdr.pageCount };
  }, db);
}

export async function moderateMediaItem(
  principal: StaffPrincipal,
  input: {
    kind: "photo" | "document";
    itemId: string;
    decision: "approved" | "rejected";
    rejectionReason?: string | null;
    now?: number;
    db?: Db;
  },
): Promise<void> {
  const db = input.db ?? (await getDbConnection()).db;
  const now = input.now ?? Date.now();

  if (input.decision === "rejected" && !input.rejectionReason?.trim()) {
    throw new ValidationError("Rejection reason is required");
  }

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    const profileId =
      input.kind === "photo"
        ? (await txCols.photos.findOne({ id: input.itemId }, { projection: { profileId: 1 } }))
            ?.profileId
        : (await txCols.documents.findOne({ id: input.itemId }, { projection: { profileId: 1 } }))
            ?.profileId;

    if (!profileId) throw new NotFoundError("Media item not found");

    const profileRow = await txCols.profiles.findOne(
      { id: profileId },
      { projection: { currentCaseId: 1 } },
    );
    const caseRow = profileRow?.currentCaseId
      ? await txCols.cases.findOne(
          { id: profileRow.currentCaseId },
          { projection: { assignedDeskId: 1, assignedMatchmakerId: 1 } },
        )
      : null;

    assertStaffPermission(principal, "P22", {
      assignedDeskId: caseRow?.assignedDeskId,
      assignedMatchmakerId: caseRow?.assignedMatchmakerId,
    });

    if (input.kind === "photo") {
      await txCols.photos.updateOne(
        { id: input.itemId },
        {
          $set: {
            moderationStatus: input.decision,
            moderatedBy: principal.staffId,
            moderatedAt: now,
            rejectionReason: input.rejectionReason ?? null,
          },
        },
      );
    } else {
      await txCols.documents.updateOne(
        { id: input.itemId },
        {
          $set: {
            moderationStatus: input.decision,
            moderatedBy: principal.staffId,
            moderatedAt: now,
            rejectionReason: input.rejectionReason ?? null,
          },
        },
      );
    }

    await writeAuditInTx(principal, txDb, {
      action: `moderation.${input.kind}.${input.decision}`,
      entityType: input.kind,
      entityId: input.itemId,
      outcome: "success",
    });
  }, db);
}

export async function authorizeAndReadProtectedFile(
  principal: Principal,
  input: {
    fileId: string;
    variant: string;
    exp: number;
    sig: string;
    secFetchSite?: string | null;
    filesDir?: string;
    gridFs?: GridFSBucket;
    now?: number;
    db?: Db;
  },
): Promise<{ bytes: Buffer; contentType: string }> {
  if (principal.kind !== "member" && principal.kind !== "staff") {
    throw new UnauthorizedError("Authentication required");
  }

  if (input.secFetchSite && input.secFetchSite === "cross-site") {
    throw new ForbiddenError("Cross-site hotlinking blocked");
  }

  if (
    !verifyFileAccessSignature(
      input.fileId,
      principal.sessionId,
      input.variant,
      input.exp,
      input.sig,
      input.now,
    )
  ) {
    throw new UnauthorizedError("Signed file URL invalid or expired");
  }

  const conn = input.db && (input.filesDir || input.gridFs) ? null : await getDbConnection();
  const db = input.db ?? conn!.db;
  const cols = getCollections(db);

  const photo = await cols.photos.findOne({ id: input.fileId, deletedAt: null });
  if (photo) {
    const profileRow = await cols.profiles.findOne({ id: photo.profileId });
    if (!profileRow) throw new NotFoundError("File not found");
    const caseRow = profileRow.currentCaseId
      ? await cols.cases.findOne(
          { id: profileRow.currentCaseId },
          { projection: { assignedDeskId: 1, assignedMatchmakerId: 1 } },
        )
      : null;

    if (principal.kind === "member") {
      const isOwner = profileRow.accountId === principal.accountId;
      let isConsentedMatch = false;
      if (!isOwner && photo.moderationStatus === "approved") {
        const photoVis = await cols.profileVisibility.findOne(
          { profileId: photo.profileId, fieldGroup: "photos" },
          { projection: { level: 1 } },
        );

        if (
          photoVis?.level === "share_on_mutual_consent" ||
          photoVis?.level === "after_mutual_consent"
        ) {
          const viewerProfiles = (
            await cols.profiles.findAll(
              { accountId: principal.accountId },
              { projection: { id: 1 } },
            )
          ).map((p) => p.id);

          if (viewerProfiles.length > 0) {
            const sharedIntro = await cols.introductions.findOne(
              {
                state: { $in: ["consented", "shared", "meeting"] },
                $or: [
                  { aProfileId: photo.profileId, bProfileId: { $in: viewerProfiles } },
                  { bProfileId: photo.profileId, aProfileId: { $in: viewerProfiles } },
                ],
              },
              { projection: { id: 1 } },
            );
            isConsentedMatch = Boolean(sharedIntro);
          }
        }
      }
      if (!isOwner && !isConsentedMatch) {
        throw new NotFoundError("File not found");
      }
    } else {
      assertStaffPermission(principal, "P06", {
        assignedDeskId: caseRow?.assignedDeskId,
        assignedMatchmakerId: caseRow?.assignedMatchmakerId,
      });
    }

    const variants = JSON.parse(photo.variants) as {
      webp: { fileKey: string; wrappedDekHex: string };
      avif: { fileKey: string; wrappedDekHex: string };
    };
    const chosen = input.variant === "avif" ? variants.avif : variants.webp;
    const contentType = input.variant === "avif" ? "image/avif" : "image/webp";
    const bytes = await readAndDecryptFile(
      chosen.fileKey,
      Buffer.from(chosen.wrappedDekHex, "hex"),
      { filesDir: input.filesDir, gridFs: input.gridFs ?? conn?.gridFs },
    );
    return { bytes, contentType };
  }

  const doc = await cols.documents.findOne({ id: input.fileId, deletedAt: null });
  if (!doc) throw new NotFoundError("File not found");
  const profileRow = await cols.profiles.findOne({ id: doc.profileId });
  if (!profileRow) throw new NotFoundError("File not found");
  const caseRow = profileRow.currentCaseId
    ? await cols.cases.findOne(
        { id: profileRow.currentCaseId },
        { projection: { assignedDeskId: 1, assignedMatchmakerId: 1 } },
      )
    : null;

  if (principal.kind === "member") {
    if (profileRow.accountId !== principal.accountId) {
      throw new NotFoundError("File not found");
    }
  } else {
    assertStaffPermission(principal, "P06", {
      assignedDeskId: caseRow?.assignedDeskId,
      assignedMatchmakerId: caseRow?.assignedMatchmakerId,
    });
  }

  const pageNum = Math.max(1, Number(input.variant.replace(/^page-/, "")) || 1);
  const pages = JSON.parse(doc.pagesJson) as Array<{
    page: number;
    fileKey: string;
    wrappedDekHex: string;
  }>;
  const pageEntry = pages.find((p) => p.page === pageNum);
  if (!pageEntry) throw new NotFoundError("Document page not found");

  const bytes = await readAndDecryptFile(
    pageEntry.fileKey,
    Buffer.from(pageEntry.wrappedDekHex, "hex"),
    { filesDir: input.filesDir, gridFs: input.gridFs ?? conn?.gridFs },
  );
  return { bytes, contentType: "image/webp" };
}

export async function deleteMemberPhoto(
  principal: MemberPrincipal,
  input: {
    profileId: string;
    photoId: string;
    filesDir?: string;
    gridFs?: GridFSBucket;
    db?: Db;
  },
): Promise<{ deleted: true }> {
  if (principal.kind !== "member") {
    throw new ForbiddenError("Member authentication required");
  }
  const conn = input.db && (input.filesDir || input.gridFs) ? null : await getDbConnection();
  const db = input.db ?? conn!.db;
  const cols = getCollections(db);

  const profileRow = await cols.profiles.findOne({
    id: input.profileId,
    accountId: principal.accountId,
    deletedAt: null,
  });
  if (!profileRow) throw new NotFoundError("Profile not found");

  const photo = await cols.photos.findOne({
    id: input.photoId,
    profileId: input.profileId,
    deletedAt: null,
  });
  if (!photo) throw new NotFoundError("Photo not found");

  const fileKeys = new Set<string>([photo.fileKey]);
  try {
    const variants = JSON.parse(photo.variants) as Record<string, { fileKey?: string }>;
    for (const v of Object.values(variants)) {
      if (v?.fileKey) fileKeys.add(v.fileKey);
    }
  } catch {
    // ignore malformed variants JSON
  }

  await withTransaction(async (txDb) => {
    const txCols = getCollections(txDb);
    await Promise.all([
      txCols.photoHashBands.deleteMany({ photoId: input.photoId }),
      txCols.photos.deleteOne({ id: input.photoId, profileId: input.profileId }),
    ]);

    if (photo.isPrimary === 1) {
      const nextPhoto = await txCols.photos
        .find({ profileId: input.profileId, deletedAt: null }, { sort: { sortOrder: 1 }, limit: 1 })
        .next();
      if (nextPhoto) {
        await txCols.photos.updateOne({ id: nextPhoto.id }, { $set: { isPrimary: 1 } });
      }
    }

    await writeAuditInTx(principal, txDb, {
      action: "photo.deleted",
      entityType: "photo",
      entityId: input.photoId,
      caseId: profileRow.currentCaseId ?? null,
      outcome: "success",
      metadata: { profileId: input.profileId },
    });
  }, db);

  const storageOpts = {
    filesDir: input.filesDir,
    gridFs: input.gridFs ?? conn?.gridFs,
  };
  for (const key of fileKeys) {
    try {
      await deleteStoredFile(key, storageOpts);
    } catch {
      // Best-effort blob cleanup after DB transaction succeeded
    }
  }

  return { deleted: true };
}
