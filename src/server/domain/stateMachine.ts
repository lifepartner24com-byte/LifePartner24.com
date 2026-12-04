export const CASE_STATES = [
  "Submitted",
  "DeskCallPending",
  "Called",
  "ConsentVerified",
  "PaymentPending",
  "PaymentConfirmed",
  "Approved",
  "Stage2Open",
  "Stage2Received",
  "UnderReview",
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
  "Closed",
] as const;

export type CaseState = (typeof CASE_STATES)[number];

export const OPEN_CASE_STATES = CASE_STATES.filter(
  (s): s is Exclude<CaseState, "Closed"> => s !== "Closed",
);

export const CLOSED_OUTCOMES = [
  "Matched",
  "Withdrawn",
  "Expired",
  "Rejected",
] as const;

export type ClosedOutcome = (typeof CLOSED_OUTCOMES)[number];

export const TRANSITION_IDS = [
  "T01", "T02", "T03", "T04", "T05", "T06", "T07", "T08", "T09", "T10",
  "T11", "T12", "T13", "T14", "T15", "T16", "T17", "T18", "T19", "T20",
  "T21", "T22", "T23", "T24", "T25", "T26", "T27", "T27b", "T28", "T29",
  "T30", "T31", "T32", "T33", "T34", "T35", "T36",
] as const;

export type TransitionId = (typeof TRANSITION_IDS)[number];

export type ActorKind = "member" | "staff" | "system";

export interface TransitionRule {
  id: TransitionId;
  from: readonly (CaseState | null)[];
  to: CaseState;
  allowedActors: readonly ActorKind[];
  allowedOutcomes?: readonly ClosedOutcome[];
}

const POST_PAYMENT_EXPIRY_FROM: readonly CaseState[] = [
  "PaymentConfirmed",
  "Approved",
  "Stage2Open",
  "Stage2Received",
  "UnderReview",
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
];

const PRE_PAYMENT_EXPIRY_FROM: readonly CaseState[] = [
  "Submitted",
  "DeskCallPending",
  "Called",
  "ConsentVerified",
];

/**
 * Authoritative Case State Machine transition table (APP_FLOW.md §3.2 T01-T36).
 * Every (from, to, transitionId) tuple not listed here is strictly rejected.
 */
export const TRANSITION_RULES: Record<TransitionId, TransitionRule> = {
  T01: { id: "T01", from: [null], to: "Submitted", allowedActors: ["member"] },
  T02: { id: "T02", from: ["Submitted"], to: "DeskCallPending", allowedActors: ["system"] },
  T03: { id: "T03", from: ["DeskCallPending"], to: "DeskCallPending", allowedActors: ["staff"] },
  T04: { id: "T04", from: ["DeskCallPending"], to: "Called", allowedActors: ["staff"] },
  T05: { id: "T05", from: ["DeskCallPending"], to: "Closed", allowedActors: ["staff", "system"], allowedOutcomes: ["Expired"] },
  T06: { id: "T06", from: ["DeskCallPending"], to: "Closed", allowedActors: ["staff"], allowedOutcomes: ["Rejected"] },
  T07: { id: "T07", from: ["Called"], to: "ConsentVerified", allowedActors: ["staff"] },
  T08: { id: "T08", from: ["Called"], to: "DeskCallPending", allowedActors: ["staff"] },
  T09: { id: "T09", from: ["Called"], to: "Closed", allowedActors: ["staff"], allowedOutcomes: ["Withdrawn"] },
  T10: { id: "T10", from: ["Called"], to: "Closed", allowedActors: ["staff"], allowedOutcomes: ["Rejected"] },
  T11: { id: "T11", from: ["ConsentVerified"], to: "PaymentPending", allowedActors: ["staff"] },
  T12: { id: "T12", from: ["PaymentPending"], to: "PaymentConfirmed", allowedActors: ["staff"] },
  T13: { id: "T13", from: ["PaymentPending"], to: "Closed", allowedActors: ["system"], allowedOutcomes: ["Expired"] },
  T14: { id: "T14", from: ["PaymentConfirmed"], to: "Approved", allowedActors: ["staff"] },
  T15: { id: "T15", from: ["PaymentConfirmed"], to: "Closed", allowedActors: ["staff"], allowedOutcomes: ["Rejected"] },
  T16: { id: "T16", from: ["Approved"], to: "Stage2Open", allowedActors: ["staff"] },
  T17: { id: "T17", from: ["Stage2Open"], to: "Stage2Received", allowedActors: ["member"] },
  T18: { id: "T18", from: ["Stage2Received"], to: "UnderReview", allowedActors: ["staff"] },
  T19: { id: "T19", from: ["UnderReview"], to: "Stage2Open", allowedActors: ["staff"] },
  T20: { id: "T20", from: ["UnderReview"], to: "Active", allowedActors: ["staff"] },
  T21: { id: "T21", from: ["UnderReview"], to: "Closed", allowedActors: ["staff"], allowedOutcomes: ["Rejected"] },
  T22: { id: "T22", from: ["Active"], to: "MatchSuggested", allowedActors: ["staff"] },
  T23: { id: "T23", from: ["MatchSuggested"], to: "Active", allowedActors: ["system"] },
  T24: { id: "T24", from: ["MatchSuggested"], to: "MemberInterested", allowedActors: ["member"] },
  T25: { id: "T25", from: ["MemberInterested"], to: "CounterpartyFlagged", allowedActors: ["system"] },
  T26: { id: "T26", from: ["CounterpartyFlagged"], to: "MatchSuggested", allowedActors: ["staff", "member"] },
  T27: { id: "T27", from: ["CounterpartyFlagged"], to: "BothConsented", allowedActors: ["staff"] },
  T27b: {
    id: "T27b",
    from: ["Active", "MatchSuggested", "MemberInterested", "CounterpartyFlagged"],
    to: "BothConsented",
    allowedActors: ["staff"],
  },
  T28: { id: "T28", from: ["BothConsented"], to: "MeetingScheduled", allowedActors: ["staff"] },
  T29: { id: "T29", from: ["BothConsented"], to: "MatchSuggested", allowedActors: ["staff"] },
  T30: { id: "T30", from: ["MeetingScheduled"], to: "MeetingScheduled", allowedActors: ["staff"] },
  T31: { id: "T31", from: ["MeetingScheduled"], to: "Closed", allowedActors: ["staff"], allowedOutcomes: ["Matched"] },
  T32: { id: "T32", from: ["MeetingScheduled"], to: "MatchSuggested", allowedActors: ["staff"] },
  T33: { id: "T33", from: OPEN_CASE_STATES, to: "Closed", allowedActors: ["member", "staff"], allowedOutcomes: ["Withdrawn"] },
  T34: { id: "T34", from: POST_PAYMENT_EXPIRY_FROM, to: "Closed", allowedActors: ["system"], allowedOutcomes: ["Expired"] },
  T35: { id: "T35", from: PRE_PAYMENT_EXPIRY_FROM, to: "Closed", allowedActors: ["system"], allowedOutcomes: ["Expired"] },
  T36: { id: "T36", from: OPEN_CASE_STATES, to: "Closed", allowedActors: ["staff"], allowedOutcomes: ["Rejected"] },
};

// Note: T26, T29, T32 may resolve to Active instead of MatchSuggested when no sent suggestions remain (APP_FLOW §3.2)
const FALLBACK_TO_ACTIVE_TRANSITIONS = new Set<TransitionId>(["T26", "T29", "T32"]);

export function isEdgeAllowed(
  fromState: CaseState | null,
  toState: CaseState,
  transitionId: TransitionId,
  actorKind: ActorKind,
  closedOutcome?: ClosedOutcome | null,
): boolean {
  const rule = TRANSITION_RULES[transitionId];
  if (!rule) return false;
  if (!rule.from.includes(fromState)) return false;
  if (!rule.allowedActors.includes(actorKind)) return false;

  const targetMatches =
    rule.to === toState ||
    (FALLBACK_TO_ACTIVE_TRANSITIONS.has(transitionId) && toState === "Active");
  if (!targetMatches) return false;

  if (toState === "Closed") {
    if (!closedOutcome || !rule.allowedOutcomes?.includes(closedOutcome)) {
      return false;
    }
  } else if (closedOutcome) {
    return false;
  }

  return true;
}

/**
 * Checks whether ANY transition rule allows moving directly between (fromState, toState)
 * for non-wildcard transitions or wildcard Closed transitions.
 */
export function isStatePairValid(
  fromState: CaseState,
  toState: CaseState,
): boolean {
  for (const rule of Object.values(TRANSITION_RULES)) {
    if (!rule.from.includes(fromState)) continue;
    if (rule.to === toState) return true;
    if (FALLBACK_TO_ACTIVE_TRANSITIONS.has(rule.id) && toState === "Active") {
      return true;
    }
  }
  return false;
}

/**
 * Computes exact age in full completed years on a given UTC/IST date from YYYY-MM-DD DOB.
 * Ages are self-declared and not ID-verified (PRD A13 / SECURITY §1.1).
 */
export function computeAgeYears(dobIso: string, nowMs = Date.now()): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobIso);
  if (!m) throw new Error("Invalid DOB format; expected YYYY-MM-DD");
  const birthYear = Number(m[1]);
  const birthMonth = Number(m[2]);
  const birthDay = Number(m[3]);

  const probe = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay));
  if (
    probe.getUTCFullYear() !== birthYear ||
    probe.getUTCMonth() !== birthMonth - 1 ||
    probe.getUTCDate() !== birthDay
  ) {
    throw new Error("Invalid calendar date");
  }

  // Evaluate current date in Asia/Kolkata (+05:30)
  const ist = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  const curYear = ist.getUTCFullYear();
  const curMonth = ist.getUTCMonth() + 1;
  const curDay = ist.getUTCDate();

  let age = curYear - birthYear;
  if (curMonth < birthMonth || (curMonth === birthMonth && curDay < birthDay)) {
    age -= 1;
  }
  return age;
}

export function extractBirthYm(dobIso: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobIso);
  if (!m) throw new Error("Invalid DOB format; expected YYYY-MM-DD");
  return Number(`${m[1]}${m[2]}`);
}

export function isMatchableState(state: CaseState): boolean {
  return (
    state === "Active" ||
    state === "MatchSuggested" ||
    state === "MemberInterested" ||
    state === "CounterpartyFlagged" ||
    state === "BothConsented" ||
    state === "MeetingScheduled"
  );
}
