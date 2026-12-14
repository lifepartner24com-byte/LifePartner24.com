export interface AccountDoc {
  _id: string;
  id: string;
  fullName: string;
  phoneHash: Buffer;
  phoneEnc: Buffer;
  phoneLast4: string;
  emailHash: Buffer | null;
  emailEnc: Buffer | null;
  emailVerifiedAt: number | null;
  passwordHash: string | null;
  failedLogins: number;
  lockedUntil: number | null;
  termsAcceptedAt: number | null;
  preferredLanguage: string;
  status: string;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
  deletedAt: number | null;
}

export interface PasswordResetTokenDoc {
  _id: string;
  id: string;
  accountId: string;
  tokenHash: Buffer;
  expiresAt: number;
  consumedAt: number | null;
  createdAt: number;
}

export interface EmailVerificationTokenDoc {
  _id: string;
  id: string;
  accountId: string;
  emailHash: Buffer;
  emailEnc: Buffer;
  tokenHash: Buffer;
  expiresAt: number;
  consumedAt: number | null;
  createdAt: number;
}

export interface MemberSessionDoc {
  _id: string;
  id: string;
  accountId: string;
  tokenHash: Buffer;
  csrfSecret: Buffer;
  createdAt: number;
  lastSeenAt: number;
  idleExpiresAt: number;
  absoluteExpiresAt: number;
  uaSummary: string;
  ipHash: Buffer;
  revokedAt: number | null;
  revokedReason: string | null;
}

export interface OtpChallengeDoc {
  _id: string;
  id: string;
  phoneHash: Buffer;
  purpose: string;
  codeHmac: Buffer;
  attempts: number;
  maxAttempts: number;
  expiresAt: number;
  consumedAt: number | null;
  createdAt: number;
  ipHash: Buffer;
}

export interface RateLimitCounterDoc {
  _id: string;
  bucketKey: string;
  windowStart: number;
  count: number;
  expiresAt: Date;
}

export interface StaffUserDoc {
  _id: string;
  id: string;
  singletonSlot: number; // Always 1 — enforces single administrator at DB level
  username: string;
  displayName: string;
  emailEnc: Buffer | null;
  passwordHash: string;
  mfaSecretEnc: Buffer | null;
  mfaEnrolledAt: number | null;
  mfaLastStep: number | null;
  status: string;
  failedLogins: number;
  lockedUntil: number | null;
  workLocation: string;
  createdBy: string | null;
  createdAt: number;
  updatedAt: number;
  lastLoginAt: number | null;
}

export interface RoleDoc {
  _id: string;
  id: string;
  key: string;
  name: string;
}

export interface StaffUserRoleDoc {
  _id: string;
  staffUserId: string;
  roleId: string;
  grantedBy: string | null;
  grantedAt: number;
}

export interface StaffSessionDoc {
  _id: string;
  id: string;
  staffUserId: string;
  tokenHash: Buffer;
  csrfSecret: Buffer;
  stage: string;
  mfaVerifiedAt: number | null;
  accessJwtSub: string;
  createdAt: number;
  lastSeenAt: number;
  idleExpiresAt: number;
  absoluteExpiresAt: number;
  uaSummary: string;
  ipHash: Buffer;
  revokedAt: number | null;
  revokedReason: string | null;
}

export interface StaffRecoveryCodeDoc {
  _id: string;
  id: string;
  staffUserId: string;
  codeHash: string;
  usedAt: number | null;
  createdAt: number;
}

export interface ProfileDoc {
  _id: string;
  id: string;
  accountId: string;
  relationship: string;
  subjectName: string;
  gender: string;
  dobEnc: Buffer;
  birthYm: number;
  maritalStatus: string;
  religionId: string;
  casteId: string | null;
  subCasteId: string | null;
  denominationId: string | null;
  communityOther: string | null;
  cityId: string | null;
  stateId: string;
  educationLevelId: string | null;
  educationSummary: string | null;
  occupationId: string | null;
  occupationSummary: string | null;
  motherTongueId: string | null;
  heightCm: number | null;
  diet: string | null;
  smoking: string | null;
  drinking: string | null;
  preferredCallWindow: string | null;
  callLanguage: string | null;
  subjectCannotConsent: number;
  dupKeyHash: Buffer;
  isMatchable: number;
  showcasePublic: number;
  activatedAt: number | null;
  pausedAt: number | null;
  currentCaseId: string | null;
  createdAt: number;
  updatedAt: number;
  deletedAt: number | null;
}

export interface CaseDoc {
  _id: string;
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
}

export interface CaseTransitionDoc {
  _id: string;
  id: string;
  caseId: string;
  transitionId: string;
  fromState: string | null;
  toState: string;
  closedOutcome: string | null;
  actorType: string;
  actorId: string | null;
  reasonCode: string | null;
  notesEnc: Buffer | null;
  requestId: string | null;
  createdAt: number;
}

export interface CallLogDoc {
  _id: string;
  id: string;
  caseId: string;
  introductionId: string | null;
  staffUserId: string;
  direction: string;
  attemptNo: number;
  calledParty: string;
  calledDifferentNumber: number;
  outcome: string;
  recordingNoticeGiven: number;
  recordingConsent: string;
  notesEnc: Buffer | null;
  startedAt: number;
  durationS: number | null;
  nextCallbackAt: number | null;
}

export interface ConsentRecordDoc {
  _id: string;
  id: string;
  profileId: string;
  caseId: string | null;
  consentType: string;
  scopeRef: string;
  status: string;
  givenBy: string;
  method: string;
  callLogId: string | null;
  calledDifferentNumber: number | null;
  recordedByStaffId: string | null;
  recordedViaAccountId: string | null;
  noticeVersion: string;
  purposeCode: string;
  evidenceNoteEnc: Buffer | null;
  createdAt: number;
}

export interface PlanDoc {
  _id: string;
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
}

export interface PaymentLedgerEntryDoc {
  _id: string;
  id: string;
  caseId: string;
  planId: string;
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
  voidedAt: number | null;
  voidVerifiedBy: string | null;
  voidVerifiedAt: number | null;
  amountOverrideReason: string | null;
}

export interface InvoiceDoc {
  _id: string;
  id: string;
  ledgerEntryId: string;
  invoiceNo: string;
  fy: string;
  issuedAt: number;
  buyerName: string;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  pdfFileKey: string | null;
}

export interface RefundDoc {
  _id: string;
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
  voidReason: string | null;
  voidedBy: string | null;
  voidedAt: number | null;
  voidVerifiedBy: string | null;
  voidVerifiedAt: number | null;
  creditNoteNo: string | null;
}

export interface RiskFlagDoc {
  _id: string;
  id: string;
  accountId: string;
  kind: string;
  detail: string;
  status: string;
  createdAt: number;
  reviewedBy: string | null;
}

export interface StaffAlertDoc {
  _id: string;
  id: string;
  kind: string;
  targetRole: string;
  caseId: string | null;
  staffUserId: string | null;
  createdAt: number;
  acknowledgedBy: string | null;
  acknowledgedAt: number | null;
}

export interface SettingDoc {
  _id: string;
  key: string;
  value: string;
  updatedBy: string | null;
  updatedAt: number;
}

export interface CacheVersionDoc {
  _id: string;
  tag: string;
  version: number;
}

export interface AuditLogDoc {
  _id: number;
  id: number;
  at: number;
  actorType: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  caseId: string | null;
  outcome: string;
  ipHash: Buffer | null;
  requestId: string;
  afterHours: number;
  metadata: string;
  prevHash: Buffer;
  hash: Buffer;
}

export interface LookupItemDoc {
  _id: string;
  id: string;
  listKey: string;
  parentId: string | null;
  labelEn: string;
  labelTe: string | null;
  labelHi: string | null;
  rank: number;
  active: number;
  updatedAt: number;
}

export interface ProfileBiodataDoc {
  _id: string;
  profileId: string;
  fullName: string | null;
  weightKg: number | null;
  complexion: string | null;
  bodyType: string | null;
  disabilityNoteEnc: Buffer | null;
  languagesKnown: string | null;
  childrenCount: number | null;
  hobbies: string | null;
  birthTimePlaceEnc: Buffer | null;
  gotraEnc: Buffer | null;
  nakshatraEnc: Buffer | null;
  rashiEnc: Buffer | null;
  doshamEnc: Buffer | null;
  churchDiocese: string | null;
  highestQualificationId: string | null;
  institution: string | null;
  additionalQualifications: string | null;
  designation: string | null;
  employer: string | null;
  employmentType: string | null;
  workCityId: string | null;
  annualIncomeEnc: Buffer | null;
  familyEnc: Buffer | null;
  familyContactPhoneEnc: Buffer | null;
  alternatePhoneEnc: Buffer | null;
  addressEnc: Buffer | null;
  submittedAt: number | null;
  reviewedAt: number | null;
  reviewedBy: string | null;
  pendingChangesEnc: Buffer | null;
  updatedAt: number;
}

export interface PartnerPreferenceDoc {
  _id: string;
  profileId: string;
  ageMin: number;
  ageMax: number;
  heightMinCm: number | null;
  heightMaxCm: number | null;
  maritalStatuses: string;
  religionIds: string | null;
  casteIds: string | null;
  denominationIds: string | null;
  educationMinRank: number | null;
  occupationIds: string | null;
  stateIds: string | null;
  cityIds: string | null;
  diets: string | null;
  strictFlags: string;
  otherExpectations: string | null;
  updatedAt: number;
}

export interface ProfileVisibilityDoc {
  _id: string;
  profileId: string;
  fieldGroup: string;
  level: string;
  updatedAt: number;
}

export interface IntakeDraftDoc {
  _id: string;
  id: string;
  accountId: string;
  profileId: string | null;
  step: number;
  dataEnc: Buffer;
  updatedAt: number;
  expiresAt: number;
}

export interface CallbackRequestDoc {
  _id: string;
  id: string;
  caseId: string;
  accountId: string;
  windowStart: number;
  windowEnd: number;
  createdAt: number;
  handledAt: number | null;
  handledBy: string | null;
}

export interface DocSequenceDoc {
  _id: string;
  kind: string;
  fy: string;
  nextNo: number;
}

export interface PhotoDoc {
  _id: string;
  id: string;
  profileId: string;
  fileKey: string;
  wrappedDek: Buffer;
  sha256: Buffer;
  phash: number;
  width: number;
  height: number;
  bytes: number;
  mime: string;
  variants: string;
  sortOrder: number;
  isPrimary: number;
  moderationStatus: string;
  moderatedBy: string | null;
  moderatedAt: number | null;
  rejectionReason: string | null;
  rightsDeclaredAt: number;
  createdAt: number;
  deletedAt: number | null;
}

export interface PhotoHashBandDoc {
  _id: string;
  photoId: string;
  band: number;
  value: number;
}

export interface DocumentDoc {
  _id: string;
  id: string;
  profileId: string;
  kind: string;
  fileKey: string;
  wrappedDek: Buffer;
  originalSha256: Buffer;
  pageCount: number;
  pagesJson: string;
  avStatus: string;
  avEngine: string;
  moderationStatus: string;
  moderatedBy: string | null;
  moderatedAt: number | null;
  rejectionReason: string | null;
  rightsDeclaredAt: number;
  createdAt: number;
  deletedAt: number | null;
}

export interface SuggestionDoc {
  _id: string;
  id: string;
  caseId: string;
  profileId: string;
  candidateProfileId: string;
  candidateCaseId: string;
  score: number;
  scoreBreakdown: string;
  algorithmVersion: string;
  status: string;
  approvedBy: string | null;
  sentAt: number | null;
  respondedAt: number | null;
  createdAt: number;
}

export interface IntroductionDoc {
  _id: string;
  id: string;
  suggestionId: string;
  aProfileId: string;
  bProfileId: string;
  aCaseId: string;
  bCaseId: string;
  pairKey: string;
  state: string;
  aConsentId: string | null;
  bConsentId: string | null;
  detailsSharedAt: number | null;
  sharedBy: string | null;
  closeReason: string | null;
  createdAt: number;
  updatedAt: number;
  closedAt: number | null;
}

export interface MeetingDoc {
  _id: string;
  id: string;
  introductionId: string;
  scheduledAt: number;
  mode: string;
  locationNoteEnc: Buffer | null;
  arrangedBy: string;
  status: string;
  aOutcome: string | null;
  bOutcome: string | null;
  outcomeNotesEnc: Buffer | null;
  followUpAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface DuplicateFlagDoc {
  _id: string;
  id: string;
  profileId: string;
  otherProfileId: string;
  kind: string;
  distance: number | null;
  status: string;
  reviewedBy: string | null;
  createdAt: number;
}

export interface NotificationTemplateDoc {
  _id: string;
  id: string;
  key: string;
  channel: string;
  dltTemplateId: string | null;
  body: string;
  allowedVars: string;
  version: number;
  active: number;
}

export interface NotificationDoc {
  _id: string;
  id: string;
  accountId: string | null;
  templateKey: string;
  channel: string;
  vars: string;
  status: string;
  providerMessageId: string | null;
  attempts: number;
  nextAttemptAt: number;
  errorCode: string | null;
  createdAt: number;
  sentAt: number | null;
  deliveredAt: number | null;
  readAt: number | null;
}

export interface NotificationPreferenceDoc {
  _id: string;
  accountId: string;
  channel: string;
  category: string;
  optedOutAt: number | null;
}

export interface WebhookEventDoc {
  _id: string;
  id: string;
  provider: string;
  eventId: string;
  receivedAt: number;
  processedAt: number | null;
}

export interface ProfileSearchDoc {
  _id: string;
  profileId: string;
  caseId: string | null;
  subjectName: string;
  refCode: string;
  searchTokens: string;
}

export interface PrivacyRequestDoc {
  _id: string;
  id: string;
  accountId: string;
  profileId: string | null;
  kind: string;
  detailsEnc: Buffer | null;
  status: string;
  legalHoldReason: string | null;
  requestedAt: number;
  completedAt: number | null;
  handledBy: string | null;
}

export interface DataExportDoc {
  _id: string;
  id: string;
  privacyRequestId: string;
  fileKey: string;
  wrappedDek: Buffer;
  expiresAt: number;
  downloadedAt: number | null;
}

export interface RetentionRunDoc {
  _id: string;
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
}

export interface EventEnquiryDoc {
  _id: string;
  id: string;
  name: string;
  phoneHash: Buffer;
  phoneEnc: Buffer;
  emailEnc: Buffer | null;
  eventType: string;
  eventDate: string | null;
  city: string | null;
  messageEnc: Buffer;
  consentAt: number;
  status: string;
  assignedTo: string | null;
  notesEnc: Buffer | null;
  createdAt: number;
  updatedAt: number;
  ipHash: Buffer;
}

export interface ContactMessageDoc {
  _id: string;
  id: string;
  name: string;
  phoneHash: Buffer;
  phoneEnc: Buffer;
  emailEnc: Buffer | null;
  topic: string;
  messageEnc: Buffer;
  consentAt: number;
  status: string;
  assignedTo: string | null;
  notesEnc: Buffer | null;
  createdAt: number;
  updatedAt: number;
  ipHash: Buffer;
}

export interface ContentPageDoc {
  _id: string;
  id: string;
  slug: string;
  locale: string;
  title: string;
  bodyMd: string;
  status: string;
  updatedBy: string | null;
  updatedAt: number;
}

export interface FaqItemDoc {
  _id: string;
  id: string;
  locale: string;
  category: string;
  question: string;
  answerMd: string;
  sortOrder: number;
  published: number;
  updatedBy: string | null;
  updatedAt: number;
}

export interface SuccessStoryDoc {
  _id: string;
  id: string;
  locale: string;
  title: string;
  summaryMd: string;
  consentEvidenceRef: string;
  published: number;
  updatedBy: string | null;
  updatedAt: number;
}

export interface ProfileShortlistDoc {
  _id: string;
  id: string;
  accountId: string;
  profileId: string;
  targetProfileId: string;
  createdAt: number;
}

export interface ProfileViewDoc {
  _id: string;
  id: string;
  viewerAccountId: string;
  viewerProfileId: string;
  targetAccountId: string;
  targetProfileId: string;
  viewedAt: number;
}

export interface MigrationDoc {
  _id: string;
  id: string;
  appliedAt: number;
}
