import crypto from "node:crypto";
import { MongoMemoryServer } from "mongodb-memory-server";
import { connectMongo } from "@/db/client";
import { getCollections } from "@/db/collections";
import { runMigrations } from "@/db/migrate";
import type { AccountDoc, CaseDoc, ProfileDoc } from "@/db/types";

interface QueryCheck {
  name: string;
  run: () => Promise<{ elapsedMs: number; stages: string[] }>;
}

function extractStages(plan: Record<string, unknown>, out: string[] = []): string[] {
  const stage = typeof plan.stage === "string" ? plan.stage : null;
  if (stage) out.push(stage);
  if (plan.inputStage && typeof plan.inputStage === "object") {
    extractStages(plan.inputStage as Record<string, unknown>, out);
  }
  if (Array.isArray(plan.inputStages)) {
    for (const child of plan.inputStages) {
      if (child && typeof child === "object") {
        extractStages(child as Record<string, unknown>, out);
      }
    }
  }
  return out;
}

async function main(): Promise<void> {
  // Supply ephemeral process env for standalone CLI execution
  process.env.FIELD_KEYS ??= `1:${"cd".repeat(32)}`;
  process.env.FILE_KEK ??= "ef".repeat(32);
  process.env.HMAC_PEPPER ??= "12".repeat(32);
  process.env.OTP_HMAC_KEY ??= "34".repeat(32);
  process.env.URL_SIGNING_KEY ??= "56".repeat(32);
  process.env.BACKUP_KEY ??= "78".repeat(32);
  process.env.MONGODB_TRANSACTIONS = "false";

  const mongod = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongod.getUri();
  process.env.MONGODB_DB_NAME = "lp24_bench";

  try {
    const conn = await connectMongo();
    await runMigrations(conn);
    const cols = getCollections(conn.db);

    const TOTAL_PROFILES = 25_000;
    const now = Date.now();
    const tSeedStart = performance.now();

    const accountsBatch: AccountDoc[] = [];
    const profilesBatch: ProfileDoc[] = [];
    const casesBatch: CaseDoc[] = [];
    const dummyBlob = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]);
    let targetPhoneHash = Buffer.alloc(32);

    for (let i = 0; i < TOTAL_PROFILES; i += 1) {
      const acctId = `a_${i}`;
      const profId = `p_${i}`;
      const caseId = `c_${i}`;
      const phoneHash = crypto
        .createHash("sha256")
        .update(`+919000${String(i).padStart(6, "0")}`)
        .digest();
      if (i === 12_500) targetPhoneHash = Buffer.from(phoneHash);

      const dupHash = Buffer.alloc(32);
      dupHash.writeUInt32BE(i, 0);

      const gender = i % 2 === 0 ? "female" : "male";
      const religionId = i % 5 === 0 ? "rel_christian" : "rel_hindu";
      const casteId = religionId === "rel_hindu" ? "caste_reddy" : null;
      const birthYm = 199500 + ((i % 12) + 1);
      const isMatchable = i % 3 === 0 ? 1 : 0;
      const caseState = i % 4 === 0 ? "DeskCallPending" : i % 3 === 0 ? "Active" : "Submitted";
      const nextCb = caseState === "DeskCallPending" ? now + (i % 1000) : null;

      accountsBatch.push({
        _id: acctId,
        id: acctId,
        fullName: `Member ${i}`,
        phoneHash,
        phoneEnc: dummyBlob,
        phoneLast4: String(i % 10000).padStart(4, "0"),
        emailHash: null,
        emailEnc: null,
        passwordHash: null,
        emailVerifiedAt: null,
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

      profilesBatch.push({
        _id: profId,
        id: profId,
        accountId: acctId,
        relationship: "self",
        subjectName: `Member ${i}`,
        gender,
        dobEnc: dummyBlob,
        birthYm,
        heightCm: 170,
        maritalStatus: "never_married",
        religionId,
        casteId,
        subCasteId: null,
        denominationId: null,
        communityOther: null,
        cityId: "city_hyd",
        stateId: "st_ts",
        educationLevelId: null,
        educationSummary: null,
        occupationId: null,
        occupationSummary: null,
        motherTongueId: null,
        diet: null,
        smoking: null,
        drinking: null,
        preferredCallWindow: null,
        callLanguage: null,
        subjectCannotConsent: 0,
        isMatchable,
        showcasePublic: 0,
        activatedAt: isMatchable ? now : null,
        pausedAt: null,
        currentCaseId: caseId,
        dupKeyHash: dupHash,
        createdAt: now + i,
        updatedAt: now + i,
        deletedAt: null,
      });

      casesBatch.push({
        _id: caseId,
        id: caseId,
        refCode: `LP-${String(i).padStart(6, "0")}`,
        profileId: profId,
        accountId: acctId,
        state: caseState,
        closedOutcome: null,
        closedReasonCode: null,
        closedAt: null,
        assignedDeskId: null,
        assignedMatchmakerId: null,
        planId: null,
        callAttempts: 0,
        nextCallbackAt: nextCb,
        slaDueAt: now + 14_400_000,
        lawyerReviewRequired: 0,
        checklist: null,
        stage2OpenedAt: null,
        activatedAt: null,
        membershipExpiresAt: null,
        version: 1,
        createdAt: now + i,
        updatedAt: now + i,
      });

      if (accountsBatch.length >= 2500) {
        await cols.accounts.insertMany(accountsBatch.splice(0));
        await cols.profiles.insertMany(profilesBatch.splice(0));
        await cols.cases.insertMany(casesBatch.splice(0));
      }
    }
    if (accountsBatch.length > 0) {
      await cols.accounts.insertMany(accountsBatch);
      await cols.profiles.insertMany(profilesBatch);
      await cols.cases.insertMany(casesBatch);
    }

    const seedMs = Math.round(performance.now() - tSeedStart);

    const checks: QueryCheck[] = [
      {
        name: "Account lookup by phoneHash (ux_accounts_phone)",
        run: async () => {
          const t0 = performance.now();
          const exp = await cols.accounts.raw
            .find({ phoneHash: targetPhoneHash, deletedAt: null })
            .limit(1)
            .explain("executionStats");
          const stages = extractStages(
            (exp.queryPlanner?.winningPlan ?? {}) as Record<string, unknown>,
          );
          return { elapsedMs: performance.now() - t0, stages };
        },
      },
      {
        name: "Desk new cases queue (ix_cases_queue_new)",
        run: async () => {
          const t0 = performance.now();
          const exp = await cols.cases.raw
            .find({ state: { $in: ["Submitted", "DeskCallPending"] }, assignedDeskId: null })
            .sort({ createdAt: 1, id: 1 })
            .limit(30)
            .explain("executionStats");
          const stages = extractStages(
            (exp.queryPlanner?.winningPlan ?? {}) as Record<string, unknown>,
          );
          return { elapsedMs: performance.now() - t0, stages };
        },
      },
      {
        name: "Deterministic matching hard filter (ix_profiles_match)",
        run: async () => {
          const t0 = performance.now();
          const exp = await cols.profiles.raw
            .find({
              isMatchable: 1,
              pausedAt: null,
              deletedAt: null,
              gender: "male",
              religionId: "rel_hindu",
              maritalStatus: "never_married",
              birthYm: { $gte: 199001, $lte: 200012 },
            })
            .limit(200)
            .explain("executionStats");
          const stages = extractStages(
            (exp.queryPlanner?.winningPlan ?? {}) as Record<string, unknown>,
          );
          return { elapsedMs: performance.now() - t0, stages };
        },
      },
      {
        name: "Case refCode lookup (ux_cases_ref)",
        run: async () => {
          const t0 = performance.now();
          const exp = await cols.cases.raw
            .find({ refCode: "LP-012500" })
            .limit(1)
            .explain("executionStats");
          const stages = extractStages(
            (exp.queryPlanner?.winningPlan ?? {}) as Record<string, unknown>,
          );
          return { elapsedMs: performance.now() - t0, stages };
        },
      },
    ];

    console.log(`SEEDED=${TOTAL_PROFILES} docs in ${seedMs}ms`);
    let hasCollScan = false;
    for (const c of checks) {
      const res = await c.run();
      if (res.stages.includes("COLLSCAN")) hasCollScan = true;
      console.log(
        `CHECK=${c.name} | MS=${res.elapsedMs.toFixed(2)} | STAGES=${JSON.stringify(res.stages)}`,
      );
    }

    await conn.close();
    if (hasCollScan) {
      console.error("ERROR: Detected unindexed COLLSCAN on hot-path query!");
      process.exit(1);
    }
  } finally {
    await mongod.stop();
  }
}

void main();
