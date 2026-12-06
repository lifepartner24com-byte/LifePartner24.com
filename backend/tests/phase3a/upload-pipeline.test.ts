import { PDFDocument as CanvasPdfDocument } from "@napi-rs/canvas";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import {
  authorizeAndReadProtectedFile,
  ForbiddenError,
  moderateMediaItem,
  NotFoundError,
  submitStage1Case,
  UnauthorizedError,
  uploadMemberDocument,
  uploadMemberPhoto,
  ValidationError,
  type MemberPrincipal,
} from "@/dal";
import { getCollections } from "@/db/collections";
import { EicarAwareStubAvScanner } from "@/services/avScanner";
import { generateId } from "@/services/crypto";
import { signFileAccessUrl } from "@/services/uploadPipeline";
import {
  createTestDbHarness,
  seedSingleAdmin,
  type TestDbHarness,
} from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(async () => {
  await harness?.cleanup();
  harness = null;
});

async function makeTestJpegWithExif(width = 700, height = 700, hue = 120): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: hue, g: 80, b: 140 },
    },
  })
    .jpeg({ quality: 85 })
    .withMetadata({
      exif: {
        IFD0: {
          Make: "SecretPhoneCam",
          Copyright: "GPS-COORD-LEAK-17.3850N",
        },
      },
    })
    .toBuffer();
}

function makeTestPdfBuffer(pageCount: number): Buffer {
  const doc = new CanvasPdfDocument();
  for (let i = 0; i < pageCount; i++) {
    const ctx = doc.beginPage(400, 600);
    ctx.fillStyle = "#101e36";
    ctx.font = "20px sans-serif";
    ctx.fillText(`Lifepartner24 Biodata Page ${i + 1}`, 24, 60);
    doc.endPage();
  }
  return doc.close();
}

async function seedStage2Member(
  db: TestDbHarness["conn"]["db"],
  name: string,
): Promise<{ member: MemberPrincipal; profileId: string; caseId: string }> {
  const cols = getCollections(db);
  const accId = generateId();
  const now = Date.now();
  await cols.accounts.insertOne({
    _id: accId,
    id: accId,
    fullName: name,
    phoneHash: Buffer.from(`ph_${accId}`),
    phoneEnc: Buffer.from(`pe_${accId}`),
    phoneLast4: "6431",
    emailHash: null,
    emailEnc: null,
    emailVerifiedAt: null,
    passwordHash: null,
    failedLogins: 0,
    lockedUntil: null,
    termsAcceptedAt: now,
    preferredLanguage: "en",
    status: "active",
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
    deletedAt: null,
  });
  const member: MemberPrincipal = {
    kind: "member",
    accountId: accId,
    sessionId: `sess_${accId}`,
    requestId: generateId(),
  };
  const res = await submitStage1Case(member, {
    relationship: "self",
    subjectName: name,
    gender: "female",
    dobIso: "1997-01-10",
    maritalStatus: "never_married",
    religionId: "rel_hindu",
    stateId: "st_ts",
    declarationsAccepted: {
      authorised: true,
      adultKnows: true,
      privacyNotice: true,
      offsitePaymentUnderstood: true,
    },
    db,
  });
  await cols.cases.updateOne({ id: res.caseId }, { $set: { state: "Stage2Open" } });
  return { member, profileId: res.profileId, caseId: res.caseId };
}

describe("Upload Pipeline (EXIF Strip, Magic Bytes, PDF CDR, AV, GridFS, Signed URLs & Hotlink)", () => {
  it("strips EXIF/GPS, detects duplicate photos, stores in encrypted GridFS, enforces AV + PDF CDR, and gates signed URLs", async () => {
    const h = await createTestDbHarness();
    harness = h;
    const { db, gridFs } = h.conn;
    const cols = getCollections(db);
    const now = Date.now();

    const a = await seedStage2Member(db, "Ananya Sharma");
    const b = await seedStage2Member(db, "Deepika Nair");

    // 1. Reject disguised HTML/script polyglot
    await expect(
      uploadMemberPhoto(a.member, {
        profileId: a.profileId,
        fileBuffer: Buffer.from("<html><script>alert(1)</script></html>"),
        rightsDeclared: true,
        gridFs,
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // 2. Reject < 600px short edge
    const smallJpeg = await makeTestJpegWithExif(400, 700);
    await expect(
      uploadMemberPhoto(a.member, {
        profileId: a.profileId,
        fileBuffer: smallJpeg,
        rightsDeclared: true,
        gridFs,
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // 3. Reject missing rights declaration
    const validJpeg = await makeTestJpegWithExif(700, 700, 120);
    await expect(
      uploadMemberPhoto(a.member, {
        profileId: a.profileId,
        fileBuffer: validJpeg,
        rightsDeclared: false,
        gridFs,
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // 4. Valid photo upload strips EXIF/GPS and stores encrypted WebP in GridFS
    const uploadA = await uploadMemberPhoto(a.member, {
      profileId: a.profileId,
      fileBuffer: validJpeg,
      rightsDeclared: true,
      gridFs,
      now,
      db,
    });
    expect(uploadA.duplicateDetected).toBe(false);

    const signedA = signFileAccessUrl(uploadA.photoId, a.member.sessionId, "webp", 60, now);
    const served = await authorizeAndReadProtectedFile(a.member, {
      fileId: uploadA.photoId,
      variant: "webp",
      exp: signedA.exp,
      sig: signedA.sig,
      secFetchSite: "same-origin",
      gridFs,
      now,
      db,
    });
    expect(served.contentType).toBe("image/webp");
    const meta = await sharp(served.bytes).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.exif).toBeUndefined();
    expect(served.bytes.includes(Buffer.from("SecretPhoneCam"))).toBe(false);
    expect(served.bytes.includes(Buffer.from("GPS-COORD-LEAK"))).toBe(false);

    // 5. Duplicate photo upload from B triggers duplicate_flags
    const uploadB = await uploadMemberPhoto(b.member, {
      profileId: b.profileId,
      fileBuffer: validJpeg,
      rightsDeclared: true,
      gridFs,
      now,
      db,
    });
    expect(uploadB.duplicateDetected).toBe(true);
    expect((await cols.duplicateFlags.findAll({})).some((d) => d.kind === "photo")).toBe(true);

    // 6. Session-bound signed URL reuse by Member B fails; cross-site hotlink fails; expired fails
    await expect(
      authorizeAndReadProtectedFile(b.member, {
        fileId: uploadA.photoId,
        variant: "webp",
        exp: signedA.exp,
        sig: signedA.sig,
        gridFs,
        now,
        db,
      }),
    ).rejects.toThrow(UnauthorizedError);

    const signedBForA = signFileAccessUrl(uploadA.photoId, b.member.sessionId, "webp", 60, now);
    await expect(
      authorizeAndReadProtectedFile(b.member, {
        fileId: uploadA.photoId,
        variant: "webp",
        exp: signedBForA.exp,
        sig: signedBForA.sig,
        gridFs,
        now,
        db,
      }),
    ).rejects.toThrow(NotFoundError);

    await expect(
      authorizeAndReadProtectedFile(a.member, {
        fileId: uploadA.photoId,
        variant: "webp",
        exp: signedA.exp,
        sig: signedA.sig,
        secFetchSite: "cross-site",
        gridFs,
        now,
        db,
      }),
    ).rejects.toThrow(ForbiddenError);

    await expect(
      authorizeAndReadProtectedFile(a.member, {
        fileId: uploadA.photoId,
        variant: "webp",
        exp: signedA.exp,
        sig: signedA.sig,
        gridFs,
        now: now + 120_000,
        db,
      }),
    ).rejects.toThrow(UnauthorizedError);

    // 7. Only after moderation + mutual consent + photo visibility opt-in can B view A's photo
    const adminPrincipal = await seedSingleAdmin(db);
    await cols.cases.updateOne(
      { id: a.caseId },
      { $set: { assignedMatchmakerId: adminPrincipal.staffId } },
    );
    await moderateMediaItem(adminPrincipal, {
      kind: "photo",
      itemId: uploadA.photoId,
      decision: "approved",
      db,
    });

    const sugId = generateId();
    await cols.suggestions.insertOne({
      _id: sugId,
      id: sugId,
      caseId: a.caseId,
      profileId: a.profileId,
      candidateProfileId: b.profileId,
      candidateCaseId: b.caseId,
      score: 85,
      scoreBreakdown: "{}",
      algorithmVersion: "v1.0",
      status: "interested",
      approvedBy: adminPrincipal.staffId,
      sentAt: now,
      respondedAt: now,
      createdAt: now,
    });
    const introId = generateId();
    await cols.introductions.insertOne({
      _id: introId,
      id: introId,
      suggestionId: sugId,
      aProfileId: a.profileId,
      bProfileId: b.profileId,
      aCaseId: a.caseId,
      bCaseId: b.caseId,
      pairKey: `${a.profileId}:${b.profileId}`,
      state: "shared",
      aConsentId: "ca",
      bConsentId: "cb",
      detailsSharedAt: now,
      sharedBy: adminPrincipal.staffId,
      closeReason: null,
      createdAt: now,
      updatedAt: now,
      closedAt: null,
    });
    await cols.profileVisibility.insertOne({
      _id: `${a.profileId}:photos`,
      profileId: a.profileId,
      fieldGroup: "photos",
      level: "share_on_mutual_consent",
      updatedAt: now,
    });

    const consentedRead = await authorizeAndReadProtectedFile(b.member, {
      fileId: uploadA.photoId,
      variant: "webp",
      exp: signedBForA.exp,
      sig: signedBForA.sig,
      gridFs,
      now,
      db,
    });
    expect(consentedRead.contentType).toBe("image/webp");

    // 8. PDF CDR & AV tests: EICAR rejected, 11-page PDF rejected, clean 2-page PDF rasterized to WebP
    const av = new EicarAwareStubAvScanner();
    await expect(
      uploadMemberDocument(a.member, {
        profileId: a.profileId,
        kind: "biodata_pdf",
        fileBuffer: Buffer.from(
          "%PDF-1.4\nX5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*",
        ),
        rightsDeclared: true,
        avScanner: av,
        gridFs,
        db,
      }),
    ).rejects.toThrow(ValidationError);

    const elevenPagePdf = makeTestPdfBuffer(11);
    await expect(
      uploadMemberDocument(a.member, {
        profileId: a.profileId,
        kind: "biodata_pdf",
        fileBuffer: elevenPagePdf,
        rightsDeclared: true,
        avScanner: av,
        gridFs,
        db,
      }),
    ).rejects.toThrow(ValidationError);

    const twoPagePdf = makeTestPdfBuffer(2);
    const docRes = await uploadMemberDocument(a.member, {
      profileId: a.profileId,
      kind: "biodata_pdf",
      fileBuffer: twoPagePdf,
      rightsDeclared: true,
      avScanner: av,
      gridFs,
      now,
      db,
    });
    expect(docRes.pageCount).toBe(2);

    const docSigned = signFileAccessUrl(docRes.documentId, a.member.sessionId, "page-2", 60, now);
    const page2 = await authorizeAndReadProtectedFile(a.member, {
      fileId: docRes.documentId,
      variant: "page-2",
      exp: docSigned.exp,
      sig: docSigned.sig,
      gridFs,
      now,
      db,
    });
    expect(page2.contentType).toBe("image/webp");
    expect(page2.bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
  });
});
