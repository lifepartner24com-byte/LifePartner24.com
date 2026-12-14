export const MATCHING_ALGORITHM_VERSION = "v1.0";

export interface MatchProfileInput {
  profileId: string;
  caseId: string;
  accountId: string;
  gender: "male" | "female";
  ageYears: number;
  birthYm: number;
  heightCm: number | null;
  maritalStatus: string;
  religionId: string;
  casteId: string | null;
  subCasteId: string | null;
  denominationId: string | null;
  cityId: string | null;
  stateId: string;
  educationLevelRank: number | null;
  occupationId: string | null;
  diet: string | null;
  motherTongueId: string | null;
  languagesKnown: string[];
  smoking: string | null;
  drinking: string | null;
  activatedAt: number;
  horoscope?: {
    gotra?: string | null;
    nakshatra?: string | null;
    rashi?: string | null;
    dosham?: string | null;
  };
}

export interface MatchPreferencesInput {
  ageMin: number;
  ageMax: number;
  heightMinCm: number | null;
  heightMaxCm: number | null;
  maritalStatuses: string[];
  religionIds: string[];
  casteIds: string[];
  denominationIds: string[];
  educationMinRank: number | null;
  occupationIds: string[];
  stateIds: string[];
  cityIds: string[];
  diets: string[];
  strictFlags: {
    religion?: boolean;
    maritalStatus?: boolean;
    caste?: boolean;
    denomination?: boolean;
    location?: boolean;
    diet?: boolean;
    height?: boolean;
    education?: boolean;
  };
}

export interface ScoreBreakdown {
  community: number;
  age: number;
  location: number;
  education: number;
  occupation: number;
  height: number;
  diet: number;
  motherTongue: number;
  habits: number;
  horoscope: number;
}

export interface RankedCandidate {
  candidateProfileId: string;
  candidateCaseId: string;
  mutualScore: number;
  aToBScore: number;
  bToAScore: number;
  breakdown: ScoreBreakdown;
}

export interface NonIdentifyingCandidateSummary {
  ageYears: number;
  heightCm: number | null;
  communityLabel: string;
  educationLabel: string;
  occupationLabel: string;
  regionLabel: string;
}

export function passesHardFilters(
  a: MatchProfileInput,
  aPrefs: MatchPreferencesInput,
  b: MatchProfileInput,
  bPrefs: MatchPreferencesInput,
): boolean {
  if (a.profileId === b.profileId) return false;
  if (a.accountId === b.accountId) return false;
  // Opposite gender matching (PRD A2)
  if (a.gender === b.gender) return false;

  // Mutual age range check (exact years verified after boundary-month check)
  if (b.ageYears < aPrefs.ageMin || b.ageYears > aPrefs.ageMax) return false;
  if (a.ageYears < bPrefs.ageMin || a.ageYears > bPrefs.ageMax) return false;

  // Marital status (strict by default)
  if (
    (aPrefs.strictFlags.maritalStatus ?? true) &&
    aPrefs.maritalStatuses.length > 0 &&
    !aPrefs.maritalStatuses.includes(b.maritalStatus)
  ) {
    return false;
  }
  if (
    (bPrefs.strictFlags.maritalStatus ?? true) &&
    bPrefs.maritalStatuses.length > 0 &&
    !bPrefs.maritalStatuses.includes(a.maritalStatus)
  ) {
    return false;
  }

  // Religion
  if (
    aPrefs.strictFlags.religion &&
    aPrefs.religionIds.length > 0 &&
    !aPrefs.religionIds.includes(b.religionId)
  ) {
    return false;
  }
  if (
    bPrefs.strictFlags.religion &&
    bPrefs.religionIds.length > 0 &&
    !bPrefs.religionIds.includes(a.religionId)
  ) {
    return false;
  }

  // Caste / denomination
  if (
    aPrefs.strictFlags.caste &&
    aPrefs.casteIds.length > 0 &&
    (!b.casteId || !aPrefs.casteIds.includes(b.casteId))
  ) {
    return false;
  }
  if (
    bPrefs.strictFlags.caste &&
    bPrefs.casteIds.length > 0 &&
    (!a.casteId || !bPrefs.casteIds.includes(a.casteId))
  ) {
    return false;
  }
  if (
    aPrefs.strictFlags.denomination &&
    aPrefs.denominationIds.length > 0 &&
    (!b.denominationId || !aPrefs.denominationIds.includes(b.denominationId))
  ) {
    return false;
  }
  if (
    bPrefs.strictFlags.denomination &&
    bPrefs.denominationIds.length > 0 &&
    (!a.denominationId || !bPrefs.denominationIds.includes(a.denominationId))
  ) {
    return false;
  }

  // Location
  if (aPrefs.strictFlags.location) {
    const cityOk = aPrefs.cityIds.length === 0 || (b.cityId !== null && aPrefs.cityIds.includes(b.cityId));
    const stateOk = aPrefs.stateIds.length === 0 || aPrefs.stateIds.includes(b.stateId);
    if (!cityOk || !stateOk) return false;
  }
  if (bPrefs.strictFlags.location) {
    const cityOk = bPrefs.cityIds.length === 0 || (a.cityId !== null && bPrefs.cityIds.includes(a.cityId));
    const stateOk = bPrefs.stateIds.length === 0 || bPrefs.stateIds.includes(a.stateId);
    if (!cityOk || !stateOk) return false;
  }

  // Diet
  if (
    aPrefs.strictFlags.diet &&
    aPrefs.diets.length > 0 &&
    (!b.diet || !aPrefs.diets.includes(b.diet))
  ) {
    return false;
  }
  if (
    bPrefs.strictFlags.diet &&
    bPrefs.diets.length > 0 &&
    (!a.diet || !bPrefs.diets.includes(a.diet))
  ) {
    return false;
  }

  // Height
  if (aPrefs.strictFlags.height && b.heightCm !== null) {
    if (aPrefs.heightMinCm !== null && b.heightCm < aPrefs.heightMinCm) return false;
    if (aPrefs.heightMaxCm !== null && b.heightCm > aPrefs.heightMaxCm) return false;
  }
  if (bPrefs.strictFlags.height && a.heightCm !== null) {
    if (bPrefs.heightMinCm !== null && a.heightCm < bPrefs.heightMinCm) return false;
    if (bPrefs.heightMaxCm !== null && a.heightCm > bPrefs.heightMaxCm) return false;
  }

  // Education minimum rank
  if (
    aPrefs.strictFlags.education &&
    aPrefs.educationMinRank !== null &&
    (b.educationLevelRank === null || b.educationLevelRank < aPrefs.educationMinRank)
  ) {
    return false;
  }
  if (
    bPrefs.strictFlags.education &&
    bPrefs.educationMinRank !== null &&
    (a.educationLevelRank === null || a.educationLevelRank < bPrefs.educationMinRank)
  ) {
    return false;
  }

  return true;
}

export function scoreOneDirection(
  seeker: MatchProfileInput,
  prefs: MatchPreferencesInput,
  candidate: MatchProfileInput,
): { total: number; breakdown: ScoreBreakdown } {
  // 1. Community (20)
  let community = 0;
  if (seeker.subCasteId && candidate.subCasteId && seeker.subCasteId === candidate.subCasteId) {
    community = 20;
  } else if (
    (seeker.casteId && candidate.casteId && seeker.casteId === candidate.casteId) ||
    (seeker.denominationId && candidate.denominationId && seeker.denominationId === candidate.denominationId)
  ) {
    community = 16;
  } else if (
    (candidate.casteId && prefs.casteIds.includes(candidate.casteId)) ||
    (candidate.denominationId && prefs.denominationIds.includes(candidate.denominationId)) ||
    prefs.religionIds.includes(candidate.religionId)
  ) {
    community = 12;
  }

  // 2. Age closeness to preferred midpoint (15)
  const mid = (prefs.ageMin + prefs.ageMax) / 2;
  const halfSpan = Math.max(1, (prefs.ageMax - prefs.ageMin) / 2);
  const ageDist = Math.abs(candidate.ageYears - mid);
  const age = Math.max(0, Math.round(15 * Math.max(0, 1 - ageDist / (halfSpan + 1))));

  // 3. Location (15)
  let location = 0;
  if (seeker.cityId && candidate.cityId && seeker.cityId === candidate.cityId) {
    location = 15;
  } else if (
    seeker.stateId === candidate.stateId ||
    (candidate.cityId && prefs.cityIds.includes(candidate.cityId)) ||
    prefs.stateIds.includes(candidate.stateId)
  ) {
    location = 9;
  }

  // 4. Education (12)
  let education = 0;
  if (prefs.educationMinRank === null) {
    education = 12;
  } else if (candidate.educationLevelRank !== null) {
    if (candidate.educationLevelRank >= prefs.educationMinRank) {
      education = 12;
    } else if (candidate.educationLevelRank === prefs.educationMinRank - 1) {
      education = 6;
    }
  }

  // 5. Occupation (8)
  const occupation =
    prefs.occupationIds.length === 0 ||
    (candidate.occupationId !== null && prefs.occupationIds.includes(candidate.occupationId))
      ? 8
      : 0;

  // 6. Height (8)
  let height = 0;
  if (candidate.heightCm !== null) {
    const minH = prefs.heightMinCm ?? 120;
    const maxH = prefs.heightMaxCm ?? 230;
    if (candidate.heightCm >= minH && candidate.heightCm <= maxH) {
      height = 8;
    } else if (candidate.heightCm >= minH - 5 && candidate.heightCm <= maxH + 5) {
      height = 4;
    }
  }

  // 7. Diet (8)
  const diet =
    prefs.diets.length === 0 || (candidate.diet !== null && prefs.diets.includes(candidate.diet))
      ? 8
      : 0;

  // 8. Mother tongue (7)
  let motherTongue = 0;
  if (seeker.motherTongueId && candidate.motherTongueId === seeker.motherTongueId) {
    motherTongue = 7;
  } else if (
    seeker.languagesKnown.some((l) => candidate.languagesKnown.includes(l))
  ) {
    motherTongue = 4;
  }

  // 9. Smoking / drinking habits (7)
  const smokeOk = !seeker.smoking || !candidate.smoking || seeker.smoking === candidate.smoking || candidate.smoking === "no";
  const drinkOk = !seeker.drinking || !candidate.drinking || seeker.drinking === candidate.drinking || candidate.drinking === "no";
  const habits = smokeOk && drinkOk ? 7 : 0;

  // 10. Horoscope compatibility where applicable (up to 8 bonus pts, capped at 100)
  let horoscope = 0;
  if (
    seeker.religionId === "rel_hindu" &&
    candidate.religionId === "rel_hindu" &&
    seeker.horoscope &&
    candidate.horoscope
  ) {
    const gA = seeker.horoscope.gotra?.trim().toLowerCase();
    const gB = candidate.horoscope.gotra?.trim().toLowerCase();
    if (gA && gB && gA !== gB) {
      horoscope += 3;
    }

    const dA = seeker.horoscope.dosham?.trim().toLowerCase();
    const dB = candidate.horoscope.dosham?.trim().toLowerCase();
    if (dA && dB) {
      const noDosham = (v: string) => v === "no" || v === "none" || v === "nil" || v === "no dosham";
      if (noDosham(dA) === noDosham(dB)) {
        horoscope += 3;
      }
    }

    const nA = seeker.horoscope.nakshatra?.trim().toLowerCase();
    const nB = candidate.horoscope.nakshatra?.trim().toLowerCase();
    const rA = seeker.horoscope.rashi?.trim().toLowerCase();
    const rB = candidate.horoscope.rashi?.trim().toLowerCase();
    if ((nA && nB && nA !== nB) || (rA && rB)) {
      horoscope += 2;
    }
  }

  const breakdown: ScoreBreakdown = {
    community,
    age,
    location,
    education,
    occupation,
    height,
    diet,
    motherTongue,
    habits,
    horoscope,
  };
  const total = Math.min(
    100,
    community + age + location + education + occupation + height + diet + motherTongue + habits + horoscope,
  );

  return { total, breakdown };
}

export function rankMutualCandidates(
  a: MatchProfileInput,
  aPrefs: MatchPreferencesInput,
  candidates: Array<{ profile: MatchProfileInput; prefs: MatchPreferencesInput }>,
  limit = 50,
): RankedCandidate[] {
  const ranked: RankedCandidate[] = [];

  for (const cand of candidates) {
    if (!passesHardFilters(a, aPrefs, cand.profile, cand.prefs)) continue;
    const aToB = scoreOneDirection(a, aPrefs, cand.profile);
    const bToA = scoreOneDirection(cand.profile, cand.prefs, a);
    const mutualScore = Math.round((aToB.total + bToA.total) / 2);

    ranked.push({
      candidateProfileId: cand.profile.profileId,
      candidateCaseId: cand.profile.caseId,
      mutualScore,
      aToBScore: aToB.total,
      bToAScore: bToA.total,
      breakdown: aToB.breakdown,
    });
  }

  ranked.sort((x, y) => {
    if (y.mutualScore !== x.mutualScore) return y.mutualScore - x.mutualScore;
    const xCand = candidates.find((c) => c.profile.profileId === x.candidateProfileId)!;
    const yCand = candidates.find((c) => c.profile.profileId === y.candidateProfileId)!;
    if (xCand.profile.activatedAt !== yCand.profile.activatedAt) {
      return xCand.profile.activatedAt - yCand.profile.activatedAt;
    }
    return x.candidateProfileId.localeCompare(y.candidateProfileId);
  });

  return ranked.slice(0, limit);
}

/**
 * Projects a candidate into a non-identifying summary ONLY (PRD FR-063):
 * never includes name, photo, employer, exact address, or contact.
 */
export function buildNonIdentifyingSummary(input: {
  ageYears: number;
  heightCm: number | null;
  religionLabel: string;
  communityLabel?: string | null;
  educationLabel?: string | null;
  occupationLabel?: string | null;
  stateLabel: string;
}): NonIdentifyingCandidateSummary {
  return {
    ageYears: input.ageYears,
    heightCm: input.heightCm,
    communityLabel: input.communityLabel
      ? `${input.religionLabel} · ${input.communityLabel}`
      : input.religionLabel,
    educationLabel: input.educationLabel ?? "Not specified",
    occupationLabel: input.occupationLabel ?? "Not specified",
    regionLabel: input.stateLabel,
  };
}
