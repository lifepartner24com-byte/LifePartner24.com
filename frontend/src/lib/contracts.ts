export type StaffQueueTab =
  | "registered"
  | "new"
  | "callbacks"
  | "stage2_review"
  | "active"
  | "my_cases";

export type VisibilityGroup =
  | "religion"
  | "caste"
  | "horoscope"
  | "income"
  | "family"
  | "photos"
  | "contact";

export type VisibilityLevel = "staff_only" | "after_mutual_consent";

export interface PublicLookupItem {
  id: string;
  listKey: string;
  parentId: string | null;
  labelEn: string;
  labelTe: string | null;
  labelHi: string | null;
  rank: number;
}

export interface PublicNavVisibility {
  about: boolean;
  plans: boolean;
  faq: boolean;
  successStories: boolean;
}

export interface PublicPlanSummary {
  id: string;
  key: string;
  name: string;
  pricePaise: number;
  gstRateBp: number;
  validityDays: number;
  inclusions: string[];
}

export interface FeaturedPublicProfile {
  profileId: string;
  displayName: string;
  age: number;
  profession: string;
  location: string;
  isPremium: boolean;
  photoUrl: string | null;
}

export interface PublicProfileDetail {
  profileId: string;
  displayName: string;
  gender: string;
  age: number;
  maritalStatus: string;
  heightCm: number | null;
  diet: string | null;
  religionLabel: string | null;
  communityLabel: string | null;
  motherTongueLabel: string | null;
  educationSummary: string | null;
  qualificationLabel: string | null;
  institution: string | null;
  profession: string | null;
  designation: string | null;
  employer: string | null;
  location: string;
  workLocation: string | null;
  familyDetails: {
    fatherOccupation?: string;
    motherOccupation?: string;
    siblings?: string;
    nativePlace?: string;
    familyValues?: string;
  } | null;
  preferences: {
    ageMin: number;
    ageMax: number;
    heightMinCm: number | null;
    heightMaxCm: number | null;
    maritalStatuses: string[];
    otherExpectations: string | null;
  } | null;
  isPremium: boolean;
  photoUrl: string | null;
}

export interface MemberDashboardSummary {
  profiles: Array<{
    profileId: string;
    subjectName: string;
    relationship: string;
    gender: string;
    maritalStatus: string;
    pausedAt: number | null;
    showcasePublic: boolean;
    completionPercent: number;
    caseId: string | null;
    refCode: string | null;
    caseState: string | null;
    closedOutcome: string | null;
    caseVersion: number | null;
    openSuggestionsCount: number;
    hasOpenCallback: boolean;
    hasLikedMatch?: boolean;
    hasMutualMatch?: boolean;
    updatedAt: number;
  }>;
  unreadNotificationsCount: number;
  needsPhone?: boolean;
}

export interface MemberProfileDetail {
  profile: {
    id: string;
    relationship: string;
    subjectName: string;
    gender: string;
    dobIso: string;
    maritalStatus: string;
    heightCm: number | null;
    religionId: string;
    casteId: string | null;
    denominationId: string | null;
    communityOther: string | null;
    stateId: string;
    cityId: string | null;
    educationSummary: string | null;
    occupationSummary: string | null;
    diet: string | null;
    smoke: string | null;
    drink: string | null;
    motherTongueId: string | null;
    pausedAt: number | null;
    showcasePublic: boolean;
    identityLocked: boolean;
  };
  caseInfo: {
    id: string;
    refCode: string;
    state: string;
    version: number;
    closedOutcome: string | null;
    stage2Editable: boolean;
    transitions: Array<{
      id: string;
      fromState: string | null;
      toState: string;
      transitionId: string;
      createdAt: number;
    }>;
  } | null;
  biodata: {
    fullName: string | null;
    weightKg: number | null;
    complexion: string | null;
    bodyType: string | null;
    disabilityNote: string | null;
    languagesKnown: string[];
    childrenCount: number | null;
    hobbies: string | null;
    birthTimePlace: string | null;
    gotra: string | null;
    nakshatra: string | null;
    rashi: string | null;
    dosham: string | null;
    churchDiocese: string | null;
    highestQualificationId: string | null;
    institution: string | null;
    yearOfPassing?: string | null;
    currentCity?: string | null;
    workCity?: string | null;
    additionalQualifications: string | null;
    designation: string | null;
    employer: string | null;
    employmentType: string | null;
    workCityId: string | null;
    annualIncome: string | null;
    family: Record<string, string> | null;
    familyContactPhone: string | null;
    alternatePhone: string | null;
    address: string | null;
    hasPendingChanges: boolean;
  } | null;
  preferences: {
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
    strictFlags: Record<string, boolean>;
    otherExpectations: string | null;
  } | null;
  visibility: Record<VisibilityGroup, VisibilityLevel>;
  consents: Record<string, boolean>;
  photos: Array<{
    id: string;
    mime: string;
    width: number;
    height: number;
    isPrimary: number;
    moderationStatus: string;
    rejectionReason: string | null;
    createdAt: number;
    thumbUrl: string;
  }>;
  documents: Array<{
    id: string;
    kind: string;
    pageCount: number;
    avStatus: string;
    moderationStatus: string;
    rejectionReason: string | null;
    createdAt: number;
    page1Url: string;
  }>;
}

export interface RankedCandidate {
  candidateProfileId: string;
  candidateCaseId: string;
  mutualScore: number;
  aToBScore: number;
  bToAScore: number;
  breakdown: Record<string, number>;
}

export interface AdminDashboardMetrics {
  totalUsers: number;
  activeUsers: number;
  newRegistrations7d: number;
  totalProfiles: number;
  pendingProfileApprovals: number;
  approvedProfiles: number;
  rejectedProfiles: number;
  openEventEnquiries: number;
  openContactMessages: number;
  pendingPhotoModeration: number;
  pendingPrivacyRequests: number;
  bridesCount: number;
  groomsCount: number;
  totalRevenuePaise: number;
  paidReceiptsCount: number;
  mutualMatchesCount: number;
  upcomingMeetingsCount: number;
  pendingVerificationList: Array<{
    accountId: string;
    subjectName: string;
    refCode: string;
    gender: string;
    phone: string;
    createdAt: number;
  }>;
  recentPayments: Array<{
    id: string;
    receiptNo: string;
    amountPaise: number;
    mode: string;
    receivedOn: string;
    subjectName: string;
    accountId: string | null;
  }>;
}

export interface AdminUserProfileItem {
  accountId: string;
  fullName: string;
  email: string | null;
  phoneMasked: string;
  phoneE164?: string;
  accountStatus: string;
  accountCreatedAt: number;
  lastLoginAt: number | null;
  profileId: string | null;
  subjectName: string | null;
  gender: string | null;
  relationship: string | null;
  educationSummary: string | null;
  occupationSummary: string | null;
  showcasePublic: boolean;
  isMatchable: boolean;
  caseId: string | null;
  refCode: string | null;
  caseState: string | null;
  closedOutcome: string | null;
  caseVersion: number | null;
  photoCount: number;
  approvedPhotoCount: number;
  primaryPhotoPreviewUrl: string | null;
  amountPaidPaise: number;
  amountPendingPaise: number;
  feeTotalPaise: number;
  paymentStatus: "Paid" | "Pending";
  biodataSubmitted: boolean;
}

export interface PublicMatchProfileCard {
  profileId: string;
  refCode: string;
  displayName: string;
  gender: string;
  ageYears: number;
  heightCm: number | null;
  maritalStatus: string;
  religionLabel?: string | null;
  casteLabel?: string | null;
  motherTongueLabel: string | null;
  currentCity: string | null;
  educationSummary: string | null;
  college: string | null;
  occupationSummary: string | null;
  designation: string | null;
  employer: string | null;
  hobbies: string | null;
  personality: string | null;
  lifestyle: string | null;
  familyValues: string | null;
  fatherOccupation: string | null;
  motherOccupation: string | null;
  siblings: string | null;
  nativePlace: string | null;
  photoUrl: string | null;
  photoUrls?: string[];
}

export interface MemberMatchRequestItem {
  requestId: string;
  fromProfileId: string;
  toProfileId: string;
  actionType: "like" | "accept";
  status: string;
  createdAt: number;
  otherProfile: PublicMatchProfileCard;
}

export interface FindMatchesPayload {
  isApproved: boolean;
  eligibleProfiles: PublicMatchProfileCard[];
  incomingRequests: MemberMatchRequestItem[];
  sentRequests: Array<{ requestId: string; toProfileId: string; actionType: string; status: string }>;
  shortlistedIds?: string[];
  profileViews?: Array<{
    viewerProfileId: string;
    viewedAt: number;
    profile: PublicMatchProfileCard;
  }>;
}

export interface AdminMatchRequestRow {
  requestId: string;
  fromProfileId: string;
  fromRefCode: string;
  fromName: string;
  toProfileId: string;
  toRefCode: string;
  toName: string;
  actionType: "like" | "accept";
  status: string;
  createdAt: number;
  sentAt: number | null;
}

export interface StaffCaseWorkspace {
  caseInfo: {
    id: string;
    refCode: string;
    profileId: string;
    accountId: string;
    state: string;
    closedOutcome: string | null;
    closedReasonCode: string | null;
    closedAt: number | null;
    assignedDeskId: string | null;
    assignedMatchmakerId: string | null;
    planId: string | null;
    callAttempts: number;
    nextCallbackAt: number | null;
    slaDueAt: number | null;
    lawyerReviewRequired: number;
    checklist: string | null;
    stage2OpenedAt: number | null;
    activatedAt: number | null;
    membershipExpiresAt: number | null;
    version: number;
    createdAt: number;
    updatedAt: number;
  };
  profileSummary: {
    id: string;
    subjectName: string;
    relationship: string;
    gender: string;
    maritalStatus: string;
    educationSummary: string | null;
    occupationSummary: string | null;
    phoneLast4: string;
    phoneE164?: string;
  };
  capabilities: {
    canViewFullProfile: boolean;
    canRevealPhone: boolean;
  };
  transitions: Array<{
    id: string;
    caseId: string;
    transitionId: string;
    fromState: string | null;
    toState: string;
    closedOutcome: string | null;
    actorType: string;
    actorId: string | null;
    reasonCode: string | null;
    createdAt: number;
  }>;
  calls: Array<{
    id: string;
    staffUserId: string;
    calledDifferentNumber: boolean;
    outcome: string;
    notes: string | null;
    startedAt: number;
    durationS: number | null;
  }>;
  consents: Array<{
    id: string;
    consentType: string;
    scopeRef: string;
    status: string;
    givenBy: string;
    method: string;
    calledDifferentNumber: number | null;
    noticeVersion: string;
    createdAt: number;
  }>;
  ledgerEntries: Array<{
    id: string;
    planId: string;
    amountPaise: number;
    mode: string;
    transactionRef: string | null;
    receivedOn: string;
    status: string;
    receiptNo: string | null;
    recordedBy: string;
    verifiedBy: string | null;
  }>;
  activePlans: Array<{
    id: string;
    key: string;
    name: string;
    pricePaise: number;
    validityDays: number;
  }>;
  watermark: string;
}

export interface StaffIntroductionItem {
  id: string;
  suggestionId: string;
  aProfileId: string;
  bProfileId: string;
  aCaseId: string;
  bCaseId: string;
  aName?: string | null;
  aRefCode?: string | null;
  bName?: string | null;
  bRefCode?: string | null;
  state: string;
  aConsentId: string | null;
  bConsentId: string | null;
  detailsSharedAt: number | null;
  closeReason: string | null;
  updatedAt: number;
}

export interface StaffLedgerData {
  entries: Array<{
    id: string;
    caseId: string;
    refCode: string;
    subjectName?: string | null;
    planId: string;
    planName: string;
    amountPaise: number;
    mode: string;
    transactionRef: string | null;
    receivedOn: string;
    status: string;
    recordedBy: string;
    recordedAt: number;
    verifiedBy: string | null;
    verifiedAt: number | null;
    receiptNo: string | null;
    notes: string | null;
    voidReason: string | null;
    voidedBy: string | null;
    voidVerifiedBy: string | null;
  }>;
  refunds: Array<{
    id: string;
    ledgerEntryId: string;
    amountPaise: number;
    mode: string;
    transactionRef: string | null;
    reason: string;
    refundedOn: string;
    status: string;
    recordedBy: string;
    recordedAt: number;
    verifiedBy: string | null;
    verifiedAt: number | null;
    creditNoteNo: string | null;
  }>;
  selectableCases: Array<{
    id: string;
    refCode: string;
    subjectName?: string | null;
    state: string;
    planId: string | null;
  }>;
  activePlans: Array<{
    id: string;
    key: string;
    name: string;
    pricePaise: number;
  }>;
  currentStaffId: string;
  todayIstDate: string;
}

export interface StaffMeetingItem {
  id: string;
  introductionId: string;
  memberAName?: string | null;
  memberARef?: string | null;
  memberBName?: string | null;
  memberBRef?: string | null;
  scheduledAt: number;
  mode: string;
  locationNote: string | null;
  status: string;
  aOutcome: string | null;
  bOutcome: string | null;
  outcomeNotes: string | null;
  followUpAt: number | null;
}

export interface StaffQueueOverview {
  tab: StaffQueueTab;
  openAlertsCount: number;
  items: Array<{
    caseId: string;
    refCode: string;
    state: string;
    callAttempts: number;
    nextCallbackAt: number | null;
    slaDueAt: number | null;
    createdAt: number;
    assignedDeskId: string | null;
    assignedMatchmakerId: string | null;
    profileId: string;
    subjectName: string;
    relationship: string;
    gender: string;
    phoneLast4: string;
    phoneE164?: string;
    lastCallOutcome: string | null;
    hasListingConsent: boolean;
    isOverdueCallback: boolean;
    isSlaBreached: boolean;
  }>;
}

export interface AdminOverview {
  staff: Array<{
    id: string;
    username: string;
    displayName: string;
    status: string;
    workLocation: string;
    lastLoginAt: number | null;
    roles: string[];
  }>;
  contentPages: Array<{
    id: string;
    slug: string;
    locale: string;
    title: string;
    bodyMd: string;
    status: string;
    updatedBy: string | null;
    updatedAt: number;
  }>;
  faqs: Array<{
    id: string;
    locale: string;
    category: string;
    question: string;
    answerMd: string;
    sortOrder: number;
    published: number;
    updatedBy: string | null;
    updatedAt: number;
  }>;
  stories: Array<{
    id: string;
    locale: string;
    title: string;
    summaryMd: string;
    consentEvidenceRef: string;
    published: number;
    updatedBy: string | null;
    updatedAt: number;
  }>;
  plans: Array<{
    id: string;
    key: string;
    name: string;
    pricePaise: number;
    gstRateBp: number;
    validityDays: number;
    inclusions: string;
    isPublic: number;
    active: number;
    sortOrder: number;
    updatedBy: string | null;
    updatedAt: number;
  }>;
  lookups: Array<{
    id: string;
    listKey: string;
    parentId: string | null;
    labelEn: string;
    labelTe: string | null;
    labelHi: string | null;
    rank: number;
    active: number;
    updatedAt: number;
  }>;
  templates: Array<{
    id: string;
    key: string;
    channel: string;
    body: string;
    version: number;
    active: number;
  }>;
  settings: Array<{
    key: string;
    value: string;
    updatedAt: number;
  }>;
  privacyRequests: Array<{
    id: string;
    accountId: string;
    profileId: string | null;
    kind: string;
    status: string;
    legalHoldReason: string | null;
    requestedAt: number;
    completedAt: number | null;
  }>;
  retentionRuns: Array<{
    id: string;
    jobKey: string;
    mode: string;
    previewRunId: string | null;
    startedBy: string | null;
    startedAt: number;
    finishedAt: number | null;
    candidateCount: number;
    affectedCount: number;
    report: string;
  }>;
}

export interface ModerationReviewData {
  pendingPhotos: Array<{
    id: string;
    profileId: string;
    subjectName: string;
    caseId: string | null;
    mime: string;
    width: number;
    height: number;
    createdAt: number;
    previewUrl: string;
  }>;
  pendingDocuments: Array<{
    id: string;
    profileId: string;
    subjectName: string;
    caseId: string | null;
    kind: string;
    pageCount: number;
    avStatus: string;
    createdAt: number;
    page1Url: string;
  }>;
  openDuplicates: Array<{
    id: string;
    profileId: string;
    otherProfileId: string;
    kind: string;
    distance: number | null;
    status: string;
    createdAt: number;
  }>;
  openRisks: Array<{
    id: string;
    accountId: string;
    kind: string;
    detail: string;
    status: string;
    createdAt: number;
  }>;
}
