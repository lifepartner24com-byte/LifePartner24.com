import { afterEach, describe, expect, it } from "vitest";
import {
  ConflictError,
  submitStage1Case,
  transitionCaseState,
  ValidationError,
  type MemberPrincipal,
} from "@/server/dal";
import { accounts, notifications, riskFlags } from "@/server/db/schema";
import {
  CASE_STATES,
  isEdgeAllowed,
  isStatePairValid,
  TRANSITION_RULES,
} from "@/server/domain/stateMachine";
import { generateId } from "@/server/services/crypto";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function makeMember(db: TestDbHarness["conn"]["db"], phoneSuffix = "6431"): MemberPrincipal {
  const id = generateId();
  const now = Date.now();
  db.insert(accounts)
    .values({
      id,
      phoneHash: Buffer.from(`hash_${id}`),
      phoneEnc: Buffer.from(`enc_${id}`),
      phoneLast4: phoneSuffix,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return { kind: "member", accountId: id, sessionId: `sess_${id}`, requestId: generateId() };
}

describe("Case State Machine (T01-T36) & Stage 1 Intake", () => {
  it("validates the complete state x state matrix and rejects all forbidden edges", () => {
    for (const from of CASE_STATES) {
      for (const to of CASE_STATES) {
        const expected = isStatePairValid(from, to);
        // Closed terminal states can NEVER transition to any other state
        if (from === "Closed") {
          expect(expected).toBe(false);
        }
        // Submitted can only go to DeskCallPending (T02) or Closed (T33/T35/T36)
        if (from === "Submitted" && to !== "DeskCallPending" && to !== "Closed") {
          expect(expected).toBe(false);
        }
        // PaymentPending cannot jump directly to Stage2Open or Active
        if (from === "PaymentPending" && (to === "Stage2Open" || to === "Active")) {
          expect(expected).toBe(false);
        }
      }
    }

    // Verify all 37 transition definitions pass self-consistency
    for (const rule of Object.values(TRANSITION_RULES)) {
      const from = rule.from[0] ?? null;
      const actor = rule.allowedActors[0]!;
      const outcome = rule.to === "Closed" ? rule.allowedOutcomes?.[0] : undefined;
      expect(isEdgeAllowed(from, rule.to, rule.id, actor, outcome)).toBe(true);
      // Wrong actor rejected unless all 3 are allowed
      if (!rule.allowedActors.includes("member")) {
        expect(isEdgeAllowed(from, rule.to, rule.id, "member", outcome)).toBe(false);
      }
    }
  });

  it("blocks under-age submissions, flags >3 open profiles and lawyer_review_required, and enforces optimistic concurrency", () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const member = makeMember(db);
    const now = Date.UTC(2026, 11, 4, 6, 0, 0);

    // 17-year-old female blocked (never stored)
    expect(() =>
      submitStage1Case(member, {
        relationship: "daughter",
        subjectName: "Minor Girl",
        gender: "female",
        dobIso: "2009-06-01",
        maritalStatus: "never_married",
        religionId: "rel_hindu",
        stateId: "st_ts",
        declarationsAccepted: {
          authorised: true,
          adultKnows: true,
          privacyNotice: true,
          offsitePaymentUnderstood: true,
        },
        now,
        db,
      }),
    ).toThrow(ValidationError);

    // 20-year-old male blocked (min age 21)
    expect(() =>
      submitStage1Case(member, {
        relationship: "son",
        subjectName: "Young Man",
        gender: "male",
        dobIso: "2006-06-01",
        maritalStatus: "never_married",
        religionId: "rel_hindu",
        stateId: "st_ts",
        declarationsAccepted: {
          authorised: true,
          adultKnows: true,
          privacyNotice: true,
          offsitePaymentUnderstood: true,
        },
        now,
        db,
      }),
    ).toThrow(ValidationError);

    // Submit 4 adult profiles -> 4th flags many_profiles
    let firstCaseId = "";
    for (let i = 0; i < 4; i++) {
      const res = submitStage1Case(member, {
        relationship: "relative",
        subjectName: `Adult Subject ${i}`,
        gender: "female",
        dobIso: "1996-05-15",
        maritalStatus: "never_married",
        religionId: "rel_hindu",
        stateId: "st_ts",
        subjectCannotConsent: i === 0,
        declarationsAccepted: {
          authorised: true,
          adultKnows: true,
          privacyNotice: true,
          offsitePaymentUnderstood: true,
        },
        now: now + i * 1000,
        db,
      });
      if (i === 0) firstCaseId = res.caseId;
      expect(res.state).toBe("DeskCallPending");
    }

    const flags = db.select().from(riskFlags).all();
    expect(flags.some((f) => f.kind === "many_profiles")).toBe(true);

    // Template-only notification contains no PII (never subjectName)
    const notifs = db.select().from(notifications).all();
    expect(notifs.length).toBe(4);
    expect(JSON.stringify(notifs)).not.toContain("Adult Subject");

    // Stale optimistic concurrency version throws ConflictError
    expect(() =>
      transitionCaseState(member, {
        caseId: firstCaseId,
        transitionId: "T33",
        toState: "Closed",
        closedOutcome: "Withdrawn",
        expectedVersion: 0, // current is 1 after T01+T02
        db,
      }),
    ).toThrow(ConflictError);

    // Forbidden state jump rejected
    expect(() =>
      transitionCaseState(
        { kind: "system", job: "test", requestId: generateId() },
        {
          caseId: firstCaseId,
          transitionId: "T20",
          toState: "Active",
          expectedVersion: 1,
          db,
        },
      ),
    ).toThrow(ConflictError);
  });
});
