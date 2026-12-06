import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { verifyAuditChain, writeAudit } from "@/dal";
import { getCollections, ImmutabilityViolationError } from "@/db/collections";
import { generateId, sanitizeFtsMatchQuery } from "@/services/crypto";
import { createEncryptedBackup } from "../../scripts/backup";
import { restoreEncryptedBackup } from "../../scripts/restore";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(async () => {
  await harness?.cleanup();
  harness = null;
});

async function seedCaseAndStaff(h: TestDbHarness) {
  const cols = getCollections(h.conn.db);
  const now = Date.now();
  const accId = generateId();
  const profId = generateId();
  const caseId = generateId();
  const planId = generateId();
  const staff1 = generateId();

  await cols.accounts.insertOne({
    _id: accId,
    id: accId,
    fullName: "Asha Devi",
    phoneHash: Buffer.from("ph1"),
    phoneEnc: Buffer.from("pe1"),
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

  await cols.profiles.insertOne({
    _id: profId,
    id: profId,
    accountId: accId,
    relationship: "self",
    subjectName: "Asha Devi",
    gender: "female",
    dobEnc: Buffer.from("dob1"),
    birthYm: 199605,
    maritalStatus: "never_married",
    religionId: "rel_hindu",
    casteId: null,
    subCasteId: null,
    denominationId: null,
    communityOther: null,
    cityId: null,
    stateId: "st_ts",
    educationLevelId: null,
    educationSummary: null,
    occupationId: null,
    occupationSummary: null,
    motherTongueId: null,
    heightCm: null,
    diet: null,
    smoking: null,
    drinking: null,
    preferredCallWindow: null,
    callLanguage: null,
    subjectCannotConsent: 0,
    dupKeyHash: Buffer.from("dup1"),
    isMatchable: 0,
    showcasePublic: 0,
    activatedAt: null,
    pausedAt: null,
    currentCaseId: caseId,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  });

  await cols.cases.insertOne({
    _id: caseId,
    id: caseId,
    refCode: "LP-TEST-01",
    profileId: profId,
    accountId: accId,
    state: "PaymentPending",
    closedOutcome: null,
    closedReasonCode: null,
    closedAt: null,
    assignedDeskId: null,
    assignedMatchmakerId: null,
    planId,
    callAttempts: 0,
    nextCallbackAt: null,
    slaDueAt: null,
    lawyerReviewRequired: 0,
    checklist: null,
    stage2OpenedAt: null,
    activatedAt: null,
    membershipExpiresAt: null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  });

  await cols.plans.insertOne({
    _id: planId,
    id: planId,
    key: "basic",
    name: "Basic",
    pricePaise: 500000,
    gstRateBp: 1800,
    validityDays: 180,
    inclusions: "[]",
    isPublic: 0,
    active: 1,
    sortOrder: 1,
    updatedBy: null,
    updatedAt: now,
  });

  await cols.staffUsers.insertOne({
    _id: staff1,
    id: staff1,
    singletonSlot: 1,
    username: "lifepartner.com@gmail.com",
    displayName: "Administrator",
    emailEnc: null,
    passwordHash: "hash",
    mfaSecretEnc: null,
    mfaEnrolledAt: null,
    mfaLastStep: null,
    status: "active",
    failedLogins: 0,
    lockedUntil: null,
    workLocation: "Hyderabad Desk",
    createdBy: null,
    createdAt: now,
    updatedAt: now,
    lastLoginAt: null,
  });

  return { accId, profId, caseId, planId, staff1, now };
}

describe("MongoDB Constraints, Immutability Wrappers & Encrypted Backup/Restore", () => {
  it("creates AES-256-GCM encrypted backup including GridFS, rejects wrong key, and restores intact DB", async () => {
    harness = await createTestDbHarness();
    const seeded = await seedCaseAndStaff(harness);
    await writeAudit(
      { kind: "system", job: "backup-test", requestId: generateId() },
      {
        action: "test.seeded",
        entityType: "case",
        entityId: seeded.caseId,
        outcome: "success",
      },
      harness.conn.db,
    );

    // Store an encrypted GridFS object to verify GridFS snapshot roundtrip
    const uploadStream = harness.conn.gridFs.openUploadStream("photos/test-blob.bin");
    await new Promise<void>((resolve, reject) => {
      uploadStream.on("error", reject);
      uploadStream.on("finish", () => resolve());
      uploadStream.end(Buffer.from("encrypted-gridfs-payload"));
    });

    const bak = await createEncryptedBackup(harness.conn, { backupDir: harness.backupDir });
    expect(fs.existsSync(bak.archivePath)).toBe(true);
    const bakBytes = fs.readFileSync(bak.archivePath);
    expect(bakBytes.includes(Buffer.from("LP-TEST-01"))).toBe(false);
    expect(bakBytes.includes(Buffer.from("encrypted-gridfs-payload"))).toBe(false);

    // Wrong key fails
    await expect(
      restoreEncryptedBackup(bak.archivePath, {
        conn: harness.conn,
        backupKeyHex: "0".repeat(64),
      }),
    ).rejects.toThrow();

    // Valid restore roundtrips documents + GridFS + audit chain
    const restoreRes = await restoreEncryptedBackup(bak.archivePath, {
      conn: harness.conn,
    });
    expect(restoreRes.auditChainValid).toBe(true);
    expect(restoreRes.restoredGridFsFiles).toBe(1);

    const cols = getCollections(harness.conn.db);
    expect(await cols.cases.findOne({ id: seeded.caseId })).toBeTruthy();
    const chain = await verifyAuditChain(
      { kind: "system", job: "verify", requestId: generateId() },
      harness.conn.db,
    );
    expect(chain.valid).toBe(true);
  });

  it("blocks DELETE and financial field tampering via Immutability wrappers & enforces single-admin unique index", async () => {
    harness = await createTestDbHarness();
    const cols = getCollections(harness.conn.db);
    const { caseId, planId, staff1, now } = await seedCaseAndStaff(harness);

    // Single-admin DB unique index prevents inserting a second staff account
    await expect(
      cols.staffUsers.insertOne({
        _id: generateId(),
        id: generateId(),
        singletonSlot: 1,
        username: "lifepartner.com@gmail.com",
        displayName: "Duplicate",
        emailEnc: null,
        passwordHash: "hash",
        mfaSecretEnc: null,
        mfaEnrolledAt: null,
        mfaLastStep: null,
        status: "active",
        failedLogins: 0,
        lockedUntil: null,
        workLocation: "Desk",
        createdBy: null,
        createdAt: now,
        updatedAt: now,
        lastLoginAt: null,
      }),
    ).rejects.toThrow(/E11000|duplicate key/);

    const ledgerId = generateId();
    await cols.paymentLedgerEntries.insertOne({
      _id: ledgerId,
      id: ledgerId,
      caseId,
      planId,
      amountPaise: 500000,
      mode: "bank_transfer",
      transactionRef: "HDFC12345678",
      receivedOn: "2026-12-04",
      amountOverrideReason: null,
      notes: null,
      status: "recorded",
      receiptNo: null,
      recordedBy: staff1,
      recordedAt: now,
      verifiedBy: null,
      verifiedAt: null,
      voidReason: null,
      voidedBy: null,
      voidedAt: null,
      voidVerifiedBy: null,
      voidVerifiedAt: null,
    });

    await cols.paymentLedgerEntries.updateOne(
      { id: ledgerId },
      { $set: { status: "verified", verifiedBy: staff1, verifiedAt: now } },
    );

    // Cannot DELETE ledger entry, invoices, or refunds
    await expect(cols.paymentLedgerEntries.deleteOne()).rejects.toThrow(
      ImmutabilityViolationError,
    );
    await expect(cols.invoices.deleteOne()).rejects.toThrow(
      ImmutabilityViolationError,
    );
    await expect(cols.refunds.deleteOne()).rejects.toThrow(
      ImmutabilityViolationError,
    );

    // Cannot mutate financial fields on payment_ledger_entries
    await expect(
      cols.paymentLedgerEntries.updateOne({ id: ledgerId }, { $set: { amountPaise: 100 } }),
    ).rejects.toThrow(ImmutabilityViolationError);
    await expect(
      cols.paymentLedgerEntries.updateOne(
        { id: ledgerId },
        { $set: { transactionRef: "OTHER123" } },
      ),
    ).rejects.toThrow(ImmutabilityViolationError);
    await expect(
      cols.paymentLedgerEntries.updateOne(
        { id: ledgerId },
        { $set: { receivedOn: "2026-12-05" } },
      ),
    ).rejects.toThrow(ImmutabilityViolationError);
    await expect(
      cols.paymentLedgerEntries.updateOne({ id: ledgerId }, { $set: { recordedBy: "other" } }),
    ).rejects.toThrow(ImmutabilityViolationError);

    // Append-only collections reject updates and deletes
    const consentId = generateId();
    await cols.consentRecords.insertOne({
      _id: consentId,
      id: consentId,
      profileId: "p1",
      caseId,
      consentType: "listing",
      scopeRef: "",
      status: "granted",
      givenBy: "subject",
      method: "phone_call",
      callLogId: "c1",
      calledDifferentNumber: 0,
      recordedByStaffId: staff1,
      recordedViaAccountId: null,
      noticeVersion: "v1",
      purposeCode: "matchmaking",
      evidenceNoteEnc: null,
      createdAt: now,
    });
    await expect(cols.consentRecords.deleteOne()).rejects.toThrow(
      ImmutabilityViolationError,
    );
    await expect(cols.consentRecords.updateOne()).rejects.toThrow(
      ImmutabilityViolationError,
    );

    // Search query sanitization & MongoDB profile_search $text index
    const sanitized = sanitizeFtsMatchQuery(`Asha NEAR/5 "OR" NOT secret*`);
    expect(sanitized).toBe(`"Asha"* "NEAR5"* "OR"* "NOT"* "secret"*`);
    await cols.profileSearch.insertOne({
      _id: "p1",
      profileId: "p1",
      caseId: caseId,
      subjectName: "Asha Devi",
      refCode: "LP-TEST-01",
      searchTokens: "Asha Devi LP-TEST-01",
    });
    const matches = await cols.profileSearch.findAll({
      $text: { $search: "Asha" },
    });
    expect(matches.length).toBe(1);
  });
});
