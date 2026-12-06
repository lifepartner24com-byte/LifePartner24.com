import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { getDbConnection, type AppDb } from "@/server/db/client";
import {
  cases,
  documents,
  duplicateFlags,
  introductions,
  photoHashBands,
  photos,
  profiles,
  profileVisibility,
} from "@/server/db/schema";
import { generateId } from "@/server/services/crypto";
import type { AvScanner } from "@/server/services/avScanner";
import {
  hammingDistanceBands,
  processDocumentPdfUpload,
  processPhotoUpload,
  readAndDecryptFile,
  verifyFileAccessSignature,
} from "@/server/services/uploadPipeline";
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
    now?: number;
    db?: AppDb;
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
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const row = db
    .select({
      profile: profiles,
      caseState: cases.state,
    })
    .from(profiles)
    .innerJoin(cases, eq(cases.id, profiles.currentCaseId))
    .where(
      and(
        eq(profiles.id, input.profileId),
        eq(profiles.accountId, principal.accountId),
        isNull(profiles.deletedAt),
      ),
    )
    .get();

  if (!row) throw new NotFoundError("Profile not found");
  if (row.caseState !== "Stage2Open") {
    throw new ConflictError("Photos can only be uploaded when Stage 2 is open");
  }

  const existingPhotos = db
    .select({ id: photos.id })
    .from(photos)
    .where(and(eq(photos.profileId, input.profileId), isNull(photos.deletedAt)))
    .all();
  if (existingPhotos.length >= 6) {
    throw new ValidationError("Maximum 6 photos allowed per profile");
  }

  let processed;
  try {
    processed = await processPhotoUpload(input.fileBuffer, {
      filesDir: input.filesDir,
    });
  } catch (err) {
    throw new ValidationError(
      err instanceof Error ? err.message : "Invalid photo upload",
    );
  }

  return db.transaction(() => {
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

    db.insert(photos)
      .values({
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
        sortOrder: existingPhotos.length,
        isPrimary: existingPhotos.length === 0 ? 1 : 0,
        moderationStatus: "pending",
        rightsDeclaredAt: now,
        createdAt: now,
      })
      .run();

    for (let band = 0; band < 4; band++) {
      db.insert(photoHashBands)
        .values({
          photoId,
          band,
          value: processed.bands[band]!,
        })
        .run();
    }

    // Duplicate check: exact sha256 or perceptual hash Hamming <= 3 via bands
    let duplicateDetected = false;
    const dupProfileIds = new Set<string>();

    const exactMatches = db
      .select({ profileId: photos.profileId })
      .from(photos)
      .where(
        and(
          eq(photos.sha256, processed.sha256),
          ne(photos.profileId, input.profileId),
          isNull(photos.deletedAt),
        ),
      )
      .all();
    for (const m of exactMatches) dupProfileIds.add(m.profileId);

    const bandCandidateIds = new Set<string>();
    for (let band = 0; band < 4; band++) {
      const hits = db
        .select({ photoId: photoHashBands.photoId })
        .from(photoHashBands)
        .where(
          and(
            eq(photoHashBands.band, band),
            eq(photoHashBands.value, processed.bands[band]!),
            ne(photoHashBands.photoId, photoId),
          ),
        )
        .all();
      for (const h of hits) bandCandidateIds.add(h.photoId);
    }

    if (bandCandidateIds.size > 0) {
      const candRows = db
        .select({
          photoId: photoHashBands.photoId,
          band: photoHashBands.band,
          value: photoHashBands.value,
          profileId: photos.profileId,
        })
        .from(photoHashBands)
        .innerJoin(photos, eq(photoHashBands.photoId, photos.id))
        .where(
          and(
            inArray(photoHashBands.photoId, [...bandCandidateIds]),
            ne(photos.profileId, input.profileId),
            isNull(photos.deletedAt),
          ),
        )
        .all();

      const byPhoto = new Map<string, { profileId: string; bands: [number, number, number, number] }>();
      for (const r of candRows) {
        let entry = byPhoto.get(r.photoId);
        if (!entry) {
          entry = { profileId: r.profileId, bands: [0, 0, 0, 0] };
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

    for (const otherId of dupProfileIds) {
      duplicateDetected = true;
      db.insert(duplicateFlags)
        .values({
          id: generateId(),
          profileId: input.profileId,
          otherProfileId: otherId,
          kind: "photo",
          status: "open",
          createdAt: now,
        })
        .onConflictDoNothing()
        .run();
    }

    writeAuditInTx(principal, db, {
      action: "upload.photo",
      entityType: "photo",
      entityId: photoId,
      outcome: "success",
      metadata: { duplicateDetected },
    });

    return { photoId, duplicateDetected };
  });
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
    now?: number;
    db?: AppDb;
  },
): Promise<{ documentId: string; pageCount: number }> {
  if (principal.kind !== "member") {
    throw new ForbiddenError("Member authentication required");
  }
  if (!input.rightsDeclared) {
    throw new ValidationError("Upload rights declaration must be accepted");
  }
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  const row = db
    .select({
      profileId: profiles.id,
      caseState: cases.state,
    })
    .from(profiles)
    .innerJoin(cases, eq(cases.id, profiles.currentCaseId))
    .where(
      and(
        eq(profiles.id, input.profileId),
        eq(profiles.accountId, principal.accountId),
        isNull(profiles.deletedAt),
      ),
    )
    .get();
  if (!row) throw new NotFoundError("Profile not found");
  if (row.caseState !== "Stage2Open") {
    throw new ConflictError("Documents can only be uploaded when Stage 2 is open");
  }

  let cdr;
  try {
    cdr = await processDocumentPdfUpload(input.fileBuffer, input.avScanner, {
      filesDir: input.filesDir,
    });
  } catch (err) {
    writeAuditInTx(principal, db, {
      action: "upload.document_rejected",
      entityType: "profile",
      entityId: input.profileId,
      outcome: "failure",
    });
    throw new ValidationError(
      err instanceof Error ? err.message : "Invalid PDF upload",
    );
  }

  return db.transaction(() => {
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

    db.insert(documents)
      .values({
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
        rightsDeclaredAt: now,
        createdAt: now,
      })
      .run();

    writeAuditInTx(principal, db, {
      action: "upload.document_cdr_clean",
      entityType: "document",
      entityId: documentId,
      outcome: "success",
      metadata: { pageCount: cdr.pageCount, kind: input.kind },
    });

    return { documentId, pageCount: cdr.pageCount };
  });
}

export function moderateMediaItem(
  principal: StaffPrincipal,
  input: {
    kind: "photo" | "document";
    itemId: string;
    decision: "approved" | "rejected";
    rejectionReason?: string | null;
    now?: number;
    db?: AppDb;
  },
): void {
  const db = input.db ?? getDbConnection().db;
  const now = input.now ?? Date.now();

  if (input.decision === "rejected" && !input.rejectionReason?.trim()) {
    throw new ValidationError("Rejection reason is required");
  }

  db.transaction(() => {
    const profileId =
      input.kind === "photo"
        ? db
            .select({ profileId: photos.profileId })
            .from(photos)
            .where(eq(photos.id, input.itemId))
            .get()?.profileId
        : db
            .select({ profileId: documents.profileId })
            .from(documents)
            .where(eq(documents.id, input.itemId))
            .get()?.profileId;

    if (!profileId) throw new NotFoundError("Media item not found");

    const caseRow = db
      .select({
        assignedDeskId: cases.assignedDeskId,
        assignedMatchmakerId: cases.assignedMatchmakerId,
      })
      .from(cases)
      .innerJoin(profiles, eq(profiles.currentCaseId, cases.id))
      .where(eq(profiles.id, profileId))
      .get();

    assertStaffPermission(principal, "P22", {
      assignedDeskId: caseRow?.assignedDeskId,
      assignedMatchmakerId: caseRow?.assignedMatchmakerId,
    });

    if (input.kind === "photo") {
      db.update(photos)
        .set({
          moderationStatus: input.decision,
          moderatedBy: principal.staffId,
          moderatedAt: now,
          rejectionReason: input.rejectionReason ?? null,
        })
        .where(eq(photos.id, input.itemId))
        .run();
    } else {
      db.update(documents)
        .set({
          moderationStatus: input.decision,
          moderatedBy: principal.staffId,
          moderatedAt: now,
          rejectionReason: input.rejectionReason ?? null,
        })
        .where(eq(documents.id, input.itemId))
        .run();
    }

    writeAuditInTx(principal, db, {
      action: `moderation.${input.kind}.${input.decision}`,
      entityType: input.kind,
      entityId: input.itemId,
      outcome: "success",
    });
  });
}

/**
 * Authorizes and decrypts a protected photo or rasterized document page.
 * Enforces:
 * - Hotlink block (`Sec-Fetch-Site` cannot be `cross-site`)
 * - Session-bound HMAC signature (`fileId | principal.sessionId | variant | exp`)
 * - Strict DAL authorization: owner member, Matchmaker/Admin (`P06`/`P22`), or mutual-consented partner with opted-in photo visibility!
 */
export function authorizeAndReadProtectedFile(
  principal: Principal,
  input: {
    fileId: string;
    variant: string;
    exp: number;
    sig: string;
    secFetchSite?: string | null;
    filesDir?: string;
    now?: number;
    db?: AppDb;
  },
): { bytes: Buffer; contentType: string } {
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

  const db = input.db ?? getDbConnection().db;

  // Lookup photo first, then document
  const photoRow = db
    .select({
      photo: photos,
      ownerAccountId: profiles.accountId,
      assignedDeskId: cases.assignedDeskId,
      assignedMatchmakerId: cases.assignedMatchmakerId,
    })
    .from(photos)
    .innerJoin(profiles, eq(photos.profileId, profiles.id))
    .leftJoin(cases, eq(cases.id, profiles.currentCaseId))
    .where(and(eq(photos.id, input.fileId), isNull(photos.deletedAt)))
    .get();

  if (photoRow) {
    if (principal.kind === "member") {
      const isOwner = photoRow.ownerAccountId === principal.accountId;
      let isConsentedMatch = false;
      if (!isOwner && photoRow.photo.moderationStatus === "approved") {
        // Check if viewer has a shared/consented introduction with this profile AND owner opted photos in
        const photoVis = db
          .select({ level: profileVisibility.level })
          .from(profileVisibility)
          .where(
            and(
              eq(profileVisibility.profileId, photoRow.photo.profileId),
              eq(profileVisibility.fieldGroup, "photos"),
            ),
          )
          .get();

        if (
          photoVis?.level === "share_on_mutual_consent" ||
          photoVis?.level === "after_mutual_consent"
        ) {
          const viewerProfiles = db
            .select({ id: profiles.id })
            .from(profiles)
            .where(eq(profiles.accountId, principal.accountId))
            .all()
            .map((p) => p.id);
          if (viewerProfiles.length > 0) {
            const sharedIntro = db
              .select({ id: introductions.id })
              .from(introductions)
              .where(
                and(
                  inArray(introductions.state, ["consented", "shared", "meeting"]),
                  or(
                    and(
                      eq(introductions.aProfileId, photoRow.photo.profileId),
                      inArray(introductions.bProfileId, viewerProfiles),
                    ),
                    and(
                      eq(introductions.bProfileId, photoRow.photo.profileId),
                      inArray(introductions.aProfileId, viewerProfiles),
                    ),
                  ),
                ),
              )
              .limit(1)
              .get();
            isConsentedMatch = Boolean(sharedIntro);
          }
        }
      }
      if (!isOwner && !isConsentedMatch) {
        throw new NotFoundError("File not found");
      }
    } else {
      assertStaffPermission(principal, "P06", {
        assignedDeskId: photoRow.assignedDeskId,
        assignedMatchmakerId: photoRow.assignedMatchmakerId,
      });
    }

    const variants = JSON.parse(photoRow.photo.variants) as {
      webp: { fileKey: string; wrappedDekHex: string };
      avif: { fileKey: string; wrappedDekHex: string };
    };
    const chosen = input.variant === "avif" ? variants.avif : variants.webp;
    const contentType = input.variant === "avif" ? "image/avif" : "image/webp";
    const bytes = readAndDecryptFile(
      chosen.fileKey,
      Buffer.from(chosen.wrappedDekHex, "hex"),
      input.filesDir,
    );
    return { bytes, contentType };
  }

  const docRow = db
    .select({
      doc: documents,
      ownerAccountId: profiles.accountId,
      assignedDeskId: cases.assignedDeskId,
      assignedMatchmakerId: cases.assignedMatchmakerId,
    })
    .from(documents)
    .innerJoin(profiles, eq(documents.profileId, profiles.id))
    .leftJoin(cases, eq(cases.id, profiles.currentCaseId))
    .where(and(eq(documents.id, input.fileId), isNull(documents.deletedAt)))
    .get();

  if (!docRow) throw new NotFoundError("File not found");
  if (principal.kind === "member") {
    if (docRow.ownerAccountId !== principal.accountId) {
      throw new NotFoundError("File not found");
    }
  } else {
    assertStaffPermission(principal, "P06", {
      assignedDeskId: docRow.assignedDeskId,
      assignedMatchmakerId: docRow.assignedMatchmakerId,
    });
  }

  const pageNum = Math.max(1, Number(input.variant.replace(/^page-/, "")) || 1);
  const pages = JSON.parse(docRow.doc.pagesJson) as Array<{
    page: number;
    fileKey: string;
    wrappedDekHex: string;
  }>;
  const pageEntry = pages.find((p) => p.page === pageNum);
  if (!pageEntry) throw new NotFoundError("Document page not found");

  const bytes = readAndDecryptFile(
    pageEntry.fileKey,
    Buffer.from(pageEntry.wrappedDekHex, "hex"),
    input.filesDir,
  );
  return { bytes, contentType: "image/webp" };
}
