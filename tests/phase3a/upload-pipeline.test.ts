import { PDFDocument as CanvasPdfDocument } from "@napi-rs/canvas";
import { eq } from "drizzle-orm";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import {
  authorizeAndReadProtectedFile,
  ForbiddenError,
  moderateMediaItem,
  NotFoundError,
  recordConsent,
  submitStage1Case,
  UnauthorizedError,
  uploadMemberDocument,
  uploadMemberPhoto,
  ValidationError,
  type MemberPrincipal,
  type StaffPrincipal,
} from "@/server/dal";
import {
  accounts,
  cases,
  duplicateFlags,
  introductions,
  profileVisibility,
  staffUsers,
  suggestions,
} from "@/server/db/schema";
import { EicarAwareStubAvScanner } from "@/server/services/avScanner";
import { generateId } from "@/server/services/crypto";
import { signFileAccessUrl } from "@/server/services/uploadPipeline";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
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

function seedStage2Member(
  db: TestDbHarness["conn"]["db"],
  name: string,
): { member: MemberPrincipal; profileId: string; caseId: string } {
  const accId = generateId();
  const now = Date.now();
  db.insert(accounts)
    .values({
      id: accId,
      phoneHash: Buffer.from(`ph_${accId}`),
      phoneEnc: Buffer.from(`pe_${accId}`),
      phoneLast4: "6431",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const member: MemberPrincipal = {
    kind: "member",
    accountId: accId,
    sessionId: `sess_${accId}`,
    requestId: generateId(),
  };
  const res = submitStage1Case(member, {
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
  db.update(cases).set({ state: "Stage2Open" }).where(eq(cases.id, res.caseId)).run();
  return { member, profileId: res.profileId, caseId: res.caseId };
}

describe("Upload Pipeline (EXIF Strip, Magic Bytes, PDF CDR, AV, Signed URLs & Hotlink)", () => {
  it("strips EXIF/GPS, detects duplicate photos, enforces AV + PDF CDR rasterization, and gates signed file URLs", async () => {
    const h = createTestDbHarness();
    harness = h;
    const db = h.conn.db;
    const now = Date.now();

    const a = seedStage2Member(db, "Ananya Sharma");
    const b = seedStage2Member(db, "Deepika Nair");

    // 1. Reject disguised HTML/script polyglot
    await expect(
      uploadMemberPhoto(a.member, {
        profileId: a.profileId,
        fileBuffer: Buffer.from("<html><script>alert(1)</script></html>"),
        rightsDeclared: true,
        filesDir: h.filesDir,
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
        filesDir: h.filesDir,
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
        filesDir: h.filesDir,
        db,
      }),
    ).rejects.toThrow(ValidationError);

    // 4. Valid photo upload strips EXIF/GPS and stores encrypted WebP/AVIF outside web root
    const uploadA = await uploadMemberPhoto(a.member, {
      profileId: a.profileId,
      fileBuffer: validJpeg,
      rightsDeclared: true,
      filesDir: h.filesDir,
      now,
      db,
    });
    expect(uploadA.duplicateDetected).toBe(false);

    const signedA = signFileAccessUrl(uploadA.photoId, a.member.sessionId, "webp", 60, now);
    const served = authorizeAndReadProtectedFile(a.member, {
      fileId: uploadA.photoId,
      variant: "webp",
      exp: signedA.exp,
      sig: signedA.sig,
      secFetchSite: "same-origin",
      filesDir: h.filesDir,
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
      filesDir: h.filesDir,
      now,
      db,
    });
    expect(uploadB.duplicateDetected).toBe(true);
    expect(db.select().from(duplicateFlags).all().some((d) => d.kind === "photo")).toBe(true);

    // 6. Session-bound signed URL reuse by Member B fails; cross-site hotlink fails; expired fails
    expect(() =>
      authorizeAndReadProtectedFile(b.member, {
        fileId: uploadA.photoId,
        variant: "webp",
        exp: signedA.exp,
        sig: signedA.sig,
        filesDir: h.filesDir,
        now,
        db,
      }),
    ).toThrow(UnauthorizedError);

    const signedBForA = signFileAccessUrl(uploadA.photoId, b.member.sessionId, "webp", 60, now);
    expect(() =>
      authorizeAndReadProtectedFile(b.member, {
        fileId: uploadA.photoId,
        variant: "webp",
        exp: signedBForA.exp,
        sig: signedBForA.sig,
        filesDir: h.filesDir,
        now,
        db,
      }),
    ).toThrow(NotFoundError);

    expect(() =>
      authorizeAndReadProtectedFile(a.member, {
        fileId: uploadA.photoId,
        variant: "webp",
        exp: signedA.exp,
        sig: signedA.sig,
        secFetchSite: "cross-site",
        filesDir: h.filesDir,
        now,
        db,
      }),
    ).toThrow(ForbiddenError);

    expect(() =>
      authorizeAndReadProtectedFile(a.member, {
        fileId: uploadA.photoId,
        variant: "webp",
        exp: signedA.exp,
        sig: signedA.sig,
        filesDir: h.filesDir,
        now: now + 120_000,
        db,
      }),
    ).toThrow(UnauthorizedError);

    // 7. Only after moderation + mutual consent + photo visibility opt-in can B view A's photo
    const mmId = generateId();
    db.insert(staffUsers)
      .values({
        id: mmId,
        username: "mm_mod",
        displayName: "MM Mod",
        passwordHash: "hash",
        mfaEnrolledAt: now,
        status: "active",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    const mmPrincipal: StaffPrincipal = {
      kind: "staff",
      staffId: mmId,
      displayName: "MM Mod",
      roles: ["matchmaker"],
      sessionId: "s_mm",
      mfa: true,
      accessJwtSub: "sub_mm",
      requestId: generateId(),
    };
    db.update(cases).set({ assignedMatchmakerId: mmId }).where(eq(cases.id, a.caseId)).run();
    moderateMediaItem(mmPrincipal, {
      kind: "photo",
      itemId: uploadA.photoId,
      decision: "approved",
      db,
    });

    const sugId = generateId();
    db.insert(suggestions)
      .values({
        id: sugId,
        caseId: a.caseId,
        profileId: a.profileId,
        candidateProfileId: b.profileId,
        candidateCaseId: b.caseId,
        score: 85,
        scoreBreakdown: "{}",
        algorithmVersion: "v1.0",
        status: "interested",
        createdAt: now,
      })
      .run();
    db.insert(introductions)
      .values({
        id: generateId(),
        suggestionId: sugId,
        aProfileId: a.profileId,
        bProfileId: b.profileId,
        aCaseId: a.caseId,
        bCaseId: b.caseId,
        pairKey: `${a.profileId}:${b.profileId}`,
        state: "shared",
        createdAt: now,
        updatedAt: now,
      })
      .run();
    db.insert(profileVisibility)
      .values({
        profileId: a.profileId,
        fieldGroup: "photos",
        level: "share_on_mutual_consent",
        updatedAt: now,
      })
      .run();

    const consentedRead = authorizeAndReadProtectedFile(b.member, {
      fileId: uploadA.photoId,
      variant: "webp",
      exp: signedBForA.exp,
      sig: signedBForA.sig,
      filesDir: h.filesDir,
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
        filesDir: h.filesDir,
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
        filesDir: h.filesDir,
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
      filesDir: h.filesDir,
      now,
      db,
    });
    expect(docRes.pageCount).toBe(2);

    const docSigned = signFileAccessUrl(docRes.documentId, a.member.sessionId, "page-2", 60, now);
    const page2 = authorizeAndReadProtectedFile(a.member, {
      fileId: docRes.documentId,
      variant: "page-2",
      exp: docSigned.exp,
      sig: docSigned.sig,
      filesDir: h.filesDir,
      now,
      db,
    });
    expect(page2.contentType).toBe("image/webp");
    expect(page2.bytes.subarray(0, 4).toString("ascii")).toBe("RIFF");
    // Suppress unused warning
    void recordConsent;
  });
});
