import crypto from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import {
  getCaseForOwner,
  listOwnSessions,
  lookupMemberSession,
  NotFoundError,
  RateLimitError,
  requestOtp,
  revokeOwnSession,
  UnauthorizedError,
  ValidationError,
  verifyOtpAndCreateSession,
  type AnonymousPrincipal,
} from "@/server/dal";
import { cases, profiles, staffAlerts } from "@/server/db/schema";
import { deriveCsrfToken, verifyCsrfToken, verifyOriginAndHost } from "@/server/security/csrf";
import { generateId } from "@/server/services/crypto";
import { ConsoleStubSmsProvider } from "@/server/services/sms";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function makeAnon(ip = "203.0.113.10"): AnonymousPrincipal {
  return {
    kind: "anonymous",
    requestId: generateId(),
    ipHash: crypto.createHash("sha256").update(ip).digest(),
    uaSummary: "Chrome on Android",
  };
}

function extractOtp(smsBody: string): string {
  const m = smsBody.match(/^(\d{6})\b/);
  if (!m) throw new Error("OTP not found in SMS body");
  return m[1]!;
}

describe("Member OTP Auth, Rate Limits, Sessions, CSRF & IDOR Protection", () => {
  it("prevents account enumeration, validates +91, burns OTP after 5 failures, and enforces rate limits + SMS budget", async () => {
    harness = createTestDbHarness({ SMS_DAILY_BUDGET: "4" });
    const db = harness.conn.db;
    const sms = new ConsoleStubSmsProvider();
    const anon = makeAnon("203.0.113.1");

    await expect(
      requestOtp(anon, { phoneRaw: "+14155551234", smsProvider: sms, db }),
    ).rejects.toThrow(ValidationError);

    // Send 1 (new number)
    const t0 = 1_700_000_000_000;
    const res1 = await requestOtp(anon, {
      phoneRaw: "9291456431",
      smsProvider: sms,
      now: t0,
      db,
    });
    expect(res1.message).toBe(
      "If your mobile number is valid, a 6-digit login code has been sent.",
    );

    const otp1 = extractOtp(sms.sent[0]!.body);
    const wrongOtp1 = otp1 === "000000" ? "111111" : "000000";

    // Verify 5 wrong attempts burns the challenge
    for (let i = 0; i < 5; i++) {
      expect(() =>
        verifyOtpAndCreateSession(anon, {
          challengeId: res1.challengeId,
          phoneRaw: "+919291456431",
          code: wrongOtp1,
          now: t0 + 1000,
          db,
        }),
      ).toThrow(UnauthorizedError);
    }
    // Even the real code now fails because challenge was burned
    expect(() =>
      verifyOtpAndCreateSession(anon, {
        challengeId: res1.challengeId,
        phoneRaw: "+919291456431",
        code: otp1,
        now: t0 + 2000,
        db,
      }),
    ).toThrow(UnauthorizedError);

    // Send 2 after 31s cooldown -> succeeds, verify succeeds and creates account
    const res2 = await requestOtp(anon, {
      phoneRaw: "+919291456431",
      smsProvider: sms,
      now: t0 + 35_000,
      db,
    });
    const otp2 = extractOtp(sms.sent[1]!.body);
    const loginRes = verifyOtpAndCreateSession(anon, {
      challengeId: res2.challengeId,
      phoneRaw: "9291456431",
      code: otp2,
      now: t0 + 40_000,
      db,
    });
    expect(loginRes.isNewAccount).toBe(true);

    // Send 3 (existing number) returns identical message (no enumeration)
    const res3 = await requestOtp(anon, {
      phoneRaw: "9291456431",
      smsProvider: sms,
      now: t0 + 75_000,
      db,
    });
    expect(res3.message).toBe(res1.message);

    // Send 4 (different number) hits 80%/100% of SMS_DAILY_BUDGET=4
    await requestOtp(anon, {
      phoneRaw: "7801013853",
      smsProvider: sms,
      now: t0 + 80_000,
      db,
    });
    const alerts = db.select().from(staffAlerts).all();
    expect(alerts.some((a) => a.kind === "sms_budget")).toBe(true);

    // Send 5 exceeds daily SMS budget -> circuit breaker opens
    await expect(
      requestOtp(anon, {
        phoneRaw: "9848012345",
        smsProvider: sms,
        now: t0 + 85_000,
        db,
      }),
    ).rejects.toThrow(RateLimitError);
  });

  it("rotates sessions, enforces CSRF/Origin, and blocks cross-member IDOR", async () => {
    harness = createTestDbHarness();
    const db = harness.conn.db;
    const sms = new ConsoleStubSmsProvider();
    const anonA = makeAnon("203.0.113.20");
    const anonB = makeAnon("203.0.113.21");
    const t0 = 1_700_000_000_000;

    // Login Member A
    const cA = await requestOtp(anonA, { phoneRaw: "9291456431", smsProvider: sms, now: t0, db });
    const sA1 = verifyOtpAndCreateSession(anonA, {
      challengeId: cA.challengeId,
      phoneRaw: "9291456431",
      code: extractOtp(sms.sent[0]!.body),
      now: t0 + 1000,
      db,
    });

    // Re-login rotates sA1
    const cA2 = await requestOtp(anonA, {
      phoneRaw: "9291456431",
      smsProvider: sms,
      now: t0 + 40_000,
      db,
    });
    const sA2 = verifyOtpAndCreateSession(anonA, {
      challengeId: cA2.challengeId,
      phoneRaw: "9291456431",
      code: extractOtp(sms.sent[1]!.body),
      previousSessionToken: sA1.sessionToken,
      now: t0 + 41_000,
      db,
    });

    expect(lookupMemberSession(anonA, sA1.sessionToken, { now: t0 + 42_000, db })).toBeNull();
    const activeA = lookupMemberSession(anonA, sA2.sessionToken, { now: t0 + 42_000, db });
    expect(activeA?.principal.accountId).toBe(sA2.accountId);

    // Login Member B
    const cB = await requestOtp(anonB, { phoneRaw: "7801013853", smsProvider: sms, now: t0, db });
    const sB = verifyOtpAndCreateSession(anonB, {
      challengeId: cB.challengeId,
      phoneRaw: "7801013853",
      code: extractOtp(sms.sent[2]!.body),
      now: t0 + 1000,
      db,
    });
    const activeB = lookupMemberSession(anonB, sB.sessionToken, { now: t0 + 2000, db })!;

    // Seed a case owned by A
    const profileId = generateId();
    const caseId = generateId();
    db.insert(profiles)
      .values({
        id: profileId,
        accountId: sA2.accountId,
        relationship: "self",
        subjectName: "Ravi Kumar",
        gender: "male",
        dobEnc: Buffer.from("dob"),
        birthYm: 199401,
        maritalStatus: "never_married",
        religionId: "rel_hindu",
        stateId: "st_ts",
        dupKeyHash: Buffer.from("dk"),
        createdAt: t0,
        updatedAt: t0,
      })
      .run();
    db.insert(cases)
      .values({
        id: caseId,
        refCode: "LP-IDOR-01",
        profileId,
        accountId: sA2.accountId,
        state: "Submitted",
        createdAt: t0,
        updatedAt: t0,
      })
      .run();

    // Member A reads own case
    expect(getCaseForOwner(activeA!.principal, caseId, { db }).refCode).toBe("LP-IDOR-01");

    // Member B attempting to read Member A's case gets NotFoundError (same as missing ID)
    expect(() => getCaseForOwner(activeB.principal, caseId, { db })).toThrow(NotFoundError);
    expect(() => getCaseForOwner(activeB.principal, "nonexistent", { db })).toThrow(NotFoundError);

    // Member B cannot revoke Member A's session
    const aSessions = listOwnSessions(activeA!.principal, { db });
    expect(aSessions.length).toBe(1);
    expect(() => revokeOwnSession(activeB.principal, aSessions[0]!.id, { db })).toThrow(
      NotFoundError,
    );

    // CSRF + Origin checks
    const validToken = deriveCsrfToken(activeA!.csrfSecret, activeA!.principal.sessionId);
    expect(verifyCsrfToken(activeA!.csrfSecret, activeA!.principal.sessionId, validToken)).toBe(
      true,
    );
    expect(verifyCsrfToken(activeA!.csrfSecret, activeA!.principal.sessionId, "tampered")).toBe(
      false,
    );
    const badOriginReq = new Request("https://lifepartner24.com/api/auth/logout", {
      method: "POST",
      headers: { origin: "https://evil.example", host: "lifepartner24.com" },
    });
    expect(verifyOriginAndHost(badOriginReq, ["https://lifepartner24.com"]).ok).toBe(false);
  });
});
