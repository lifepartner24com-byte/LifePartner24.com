import {
  blob,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(),
  phoneHash: blob("phone_hash", { mode: "buffer" }).notNull().unique(),
  phoneEnc: blob("phone_enc", { mode: "buffer" }).notNull(),
  phoneLast4: text("phone_last4").notNull(),
  emailHash: blob("email_hash", { mode: "buffer" }),
  emailEnc: blob("email_enc", { mode: "buffer" }),
  emailVerifiedAt: integer("email_verified_at"),
  preferredLanguage: text("preferred_language").notNull().default("en"),
  status: text("status").notNull().default("active"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  lastLoginAt: integer("last_login_at"),
  deletedAt: integer("deleted_at"),
});

export const memberSessions = sqliteTable("member_sessions", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
  csrfSecret: blob("csrf_secret", { mode: "buffer" }).notNull(),
  createdAt: integer("created_at").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
  idleExpiresAt: integer("idle_expires_at").notNull(),
  absoluteExpiresAt: integer("absolute_expires_at").notNull(),
  uaSummary: text("ua_summary").notNull(),
  ipHash: blob("ip_hash", { mode: "buffer" }).notNull(),
  revokedAt: integer("revoked_at"),
  revokedReason: text("revoked_reason"),
});

export const otpChallenges = sqliteTable("otp_challenges", {
  id: text("id").primaryKey(),
  phoneHash: blob("phone_hash", { mode: "buffer" }).notNull(),
  codeHash: blob("code_hash", { mode: "buffer" }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: integer("expires_at").notNull(),
  consumedAt: integer("consumed_at"),
  createdAt: integer("created_at").notNull(),
  ipHash: blob("ip_hash", { mode: "buffer" }).notNull(),
});

export const rateLimitCounters = sqliteTable(
  "rate_limit_counters",
  {
    bucketKey: text("bucket_key").notNull(),
    windowStart: integer("window_start").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.bucketKey, t.windowStart] })],
);

export const staffUsers = sqliteTable("staff_users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  emailEnc: blob("email_enc", { mode: "buffer" }),
  passwordHash: text("password_hash").notNull(),
  mfaSecretEnc: blob("mfa_secret_enc", { mode: "buffer" }),
  mfaEnrolledAt: integer("mfa_enrolled_at"),
  mfaLastStep: integer("mfa_last_step"),
  status: text("status").notNull().default("pending_setup"),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: integer("locked_until"),
  workLocation: text("work_location").notNull().default("office"),
  createdBy: text("created_by"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  lastLoginAt: integer("last_login_at"),
});

export const roles = sqliteTable("roles", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
});

export const staffUserRoles = sqliteTable(
  "staff_user_roles",
  {
    staffUserId: text("staff_user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    roleId: text("role_id")
      .notNull()
      .references(() => roles.id, { onDelete: "cascade" }),
    grantedBy: text("granted_by").references(() => staffUsers.id),
    grantedAt: integer("granted_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.staffUserId, t.roleId] })],
);

export const staffSessions = sqliteTable("staff_sessions", {
  id: text("id").primaryKey(),
  staffUserId: text("staff_user_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "cascade" }),
  tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
  csrfSecret: blob("csrf_secret", { mode: "buffer" }).notNull(),
  stage: text("stage").notNull().default("pre_mfa"),
  mfaVerifiedAt: integer("mfa_verified_at"),
  accessJwtSub: text("access_jwt_sub").notNull(),
  createdAt: integer("created_at").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
  idleExpiresAt: integer("idle_expires_at").notNull(),
  absoluteExpiresAt: integer("absolute_expires_at").notNull(),
  uaSummary: text("ua_summary").notNull(),
  ipHash: blob("ip_hash", { mode: "buffer" }).notNull(),
  revokedAt: integer("revoked_at"),
  revokedReason: text("revoked_reason"),
});

export const staffRecoveryCodes = sqliteTable("staff_recovery_codes", {
  id: text("id").primaryKey(),
  staffUserId: text("staff_user_id")
    .notNull()
    .references(() => staffUsers.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  usedAt: integer("used_at"),
  createdAt: integer("created_at").notNull(),
});

export const staffSetupTokens = sqliteTable("staff_setup_tokens", {
  id: text("id").primaryKey(),
  tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
  createdAt: integer("created_at").notNull(),
});

export const profiles = sqliteTable("profiles", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  relationship: text("relationship").notNull(),
  subjectName: text("subject_name").notNull(),
  gender: text("gender").notNull(),
  dobEnc: blob("dob_enc", { mode: "buffer" }).notNull(),
  birthYm: integer("birth_ym").notNull(),
  maritalStatus: text("marital_status").notNull(),
  religionId: text("religion_id").notNull(),
  casteId: text("caste_id"),
  subCasteId: text("sub_caste_id"),
  denominationId: text("denomination_id"),
  communityOther: text("community_other"),
  cityId: text("city_id"),
  stateId: text("state_id").notNull(),
  educationLevelId: text("education_level_id"),
  educationSummary: text("education_summary"),
  occupationId: text("occupation_id"),
  occupationSummary: text("occupation_summary"),
  motherTongueId: text("mother_tongue_id"),
  heightCm: integer("height_cm"),
  diet: text("diet"),
  smoking: text("smoking"),
  drinking: text("drinking"),
  preferredCallWindow: text("preferred_call_window"),
  callLanguage: text("call_language"),
  subjectCannotConsent: integer("subject_cannot_consent").notNull().default(0),
  dupKeyHash: blob("dup_key_hash", { mode: "buffer" }).notNull(),
  isMatchable: integer("is_matchable").notNull().default(0),
  activatedAt: integer("activated_at"),
  pausedAt: integer("paused_at"),
  currentCaseId: text("current_case_id"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  deletedAt: integer("deleted_at"),
});

export const cases = sqliteTable("cases", {
  id: text("id").primaryKey(),
  refCode: text("ref_code").notNull().unique(),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  state: text("state").notNull(),
  closedOutcome: text("closed_outcome"),
  closedReasonCode: text("closed_reason_code"),
  closedAt: integer("closed_at"),
  assignedDeskId: text("assigned_desk_id").references(() => staffUsers.id),
  assignedMatchmakerId: text("assigned_matchmaker_id").references(() => staffUsers.id),
  planId: text("plan_id"),
  callAttempts: integer("call_attempts").notNull().default(0),
  nextCallbackAt: integer("next_callback_at"),
  slaDueAt: integer("sla_due_at"),
  lawyerReviewRequired: integer("lawyer_review_required").notNull().default(0),
  checklist: text("checklist"),
  stage2OpenedAt: integer("stage2_opened_at"),
  activatedAt: integer("activated_at"),
  membershipExpiresAt: integer("membership_expires_at"),
  version: integer("version").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const caseTransitions = sqliteTable("case_transitions", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => cases.id, { onDelete: "cascade" }),
  transitionId: text("transition_id").notNull(),
  fromState: text("from_state"),
  toState: text("to_state").notNull(),
  closedOutcome: text("closed_outcome"),
  actorType: text("actor_type").notNull(),
  actorId: text("actor_id"),
  reasonCode: text("reason_code"),
  notesEnc: blob("notes_enc", { mode: "buffer" }),
  requestId: text("request_id"),
  createdAt: integer("created_at").notNull(),
});

export const callLogs = sqliteTable("call_logs", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => cases.id, { onDelete: "cascade" }),
  introductionId: text("introduction_id"),
  staffUserId: text("staff_user_id")
    .notNull()
    .references(() => staffUsers.id),
  direction: text("direction").notNull(),
  attemptNo: integer("attempt_no").notNull(),
  calledParty: text("called_party").notNull(),
  calledDifferentNumber: integer("called_different_number").notNull().default(0),
  outcome: text("outcome").notNull(),
  recordingNoticeGiven: integer("recording_notice_given").notNull(),
  recordingConsent: text("recording_consent").notNull(),
  notesEnc: blob("notes_enc", { mode: "buffer" }),
  startedAt: integer("started_at").notNull(),
  durationS: integer("duration_s"),
  nextCallbackAt: integer("next_callback_at"),
});

export const consentRecords = sqliteTable("consent_records", {
  id: text("id").primaryKey(),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  caseId: text("case_id").references(() => cases.id),
  consentType: text("consent_type").notNull(),
  scopeRef: text("scope_ref").notNull().default(""),
  status: text("status").notNull(),
  givenBy: text("given_by").notNull(),
  method: text("method").notNull(),
  callLogId: text("call_log_id").references(() => callLogs.id),
  calledDifferentNumber: integer("called_different_number"),
  recordedByStaffId: text("recorded_by_staff_id").references(() => staffUsers.id),
  recordedViaAccountId: text("recorded_via_account_id").references(() => accounts.id),
  noticeVersion: text("notice_version").notNull(),
  purposeCode: text("purpose_code").notNull(),
  evidenceNoteEnc: blob("evidence_note_enc", { mode: "buffer" }),
  createdAt: integer("created_at").notNull(),
});

export const plans = sqliteTable("plans", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  pricePaise: integer("price_paise").notNull(),
  gstRateBp: integer("gst_rate_bp").notNull().default(1800),
  validityDays: integer("validity_days").notNull(),
  inclusions: text("inclusions").notNull(),
  isPublic: integer("is_public").notNull().default(0),
  active: integer("active").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(0),
  updatedBy: text("updated_by").references(() => staffUsers.id),
  updatedAt: integer("updated_at").notNull(),
});

export const paymentLedgerEntries = sqliteTable("payment_ledger_entries", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => cases.id),
  planId: text("plan_id")
    .notNull()
    .references(() => plans.id),
  amountPaise: integer("amount_paise").notNull(),
  mode: text("mode").notNull(),
  transactionRef: text("transaction_ref"),
  receivedOn: text("received_on").notNull(),
  status: text("status").notNull().default("recorded"),
  recordedBy: text("recorded_by")
    .notNull()
    .references(() => staffUsers.id),
  recordedAt: integer("recorded_at").notNull(),
  verifiedBy: text("verified_by").references(() => staffUsers.id),
  verifiedAt: integer("verified_at"),
  receiptNo: text("receipt_no").unique(),
  notes: text("notes"),
  voidReason: text("void_reason"),
  voidedBy: text("voided_by").references(() => staffUsers.id),
  voidedAt: integer("voided_at"),
  voidVerifiedBy: text("void_verified_by").references(() => staffUsers.id),
  voidVerifiedAt: integer("void_verified_at"),
  amountOverrideReason: text("amount_override_reason"),
});

export const invoices = sqliteTable("invoices", {
  id: text("id").primaryKey(),
  ledgerEntryId: text("ledger_entry_id")
    .notNull()
    .unique()
    .references(() => paymentLedgerEntries.id),
  invoiceNo: text("invoice_no").notNull().unique(),
  fy: text("fy").notNull(),
  issuedAt: integer("issued_at").notNull(),
  buyerName: text("buyer_name").notNull(),
  taxablePaise: integer("taxable_paise").notNull(),
  cgstPaise: integer("cgst_paise").notNull(),
  sgstPaise: integer("sgst_paise").notNull(),
  igstPaise: integer("igst_paise").notNull(),
  totalPaise: integer("total_paise").notNull(),
  pdfFileKey: text("pdf_file_key"),
});

export const refunds = sqliteTable("refunds", {
  id: text("id").primaryKey(),
  ledgerEntryId: text("ledger_entry_id")
    .notNull()
    .references(() => paymentLedgerEntries.id),
  amountPaise: integer("amount_paise").notNull(),
  mode: text("mode").notNull(),
  transactionRef: text("transaction_ref"),
  reason: text("reason").notNull(),
  refundedOn: text("refunded_on").notNull(),
  status: text("status").notNull().default("recorded"),
  recordedBy: text("recorded_by")
    .notNull()
    .references(() => staffUsers.id),
  recordedAt: integer("recorded_at").notNull(),
  verifiedBy: text("verified_by").references(() => staffUsers.id),
  verifiedAt: integer("verified_at"),
  voidReason: text("void_reason"),
  voidedBy: text("voided_by").references(() => staffUsers.id),
  voidedAt: integer("voided_at"),
  voidVerifiedBy: text("void_verified_by").references(() => staffUsers.id),
  voidVerifiedAt: integer("void_verified_at"),
  creditNoteNo: text("credit_note_no").unique(),
});

export const riskFlags = sqliteTable("risk_flags", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  detail: text("detail").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: integer("created_at").notNull(),
  reviewedBy: text("reviewed_by").references(() => staffUsers.id),
});

export const staffAlerts = sqliteTable("staff_alerts", {
  id: text("id").primaryKey(),
  kind: text("kind").notNull(),
  targetRole: text("target_role").notNull(),
  caseId: text("case_id").references(() => cases.id),
  staffUserId: text("staff_user_id").references(() => staffUsers.id),
  createdAt: integer("created_at").notNull(),
  acknowledgedBy: text("acknowledged_by").references(() => staffUsers.id),
  acknowledgedAt: integer("acknowledged_at"),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedBy: text("updated_by").references(() => staffUsers.id),
  updatedAt: integer("updated_at").notNull(),
});

export const cacheVersions = sqliteTable("cache_versions", {
  tag: text("tag").primaryKey(),
  version: integer("version").notNull().default(1),
});

export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: integer("at").notNull(),
  actorType: text("actor_type").notNull(),
  actorId: text("actor_id"),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  caseId: text("case_id"),
  outcome: text("outcome").notNull(),
  ipHash: blob("ip_hash", { mode: "buffer" }),
  requestId: text("request_id").notNull(),
  afterHours: integer("after_hours").notNull().default(0),
  metadata: text("metadata").notNull(),
  prevHash: blob("prev_hash", { mode: "buffer" }).notNull(),
  hash: blob("hash", { mode: "buffer" }).notNull(),
});

export const lookupItems = sqliteTable("lookup_items", {
  id: text("id").primaryKey(),
  listKey: text("list_key").notNull(),
  parentId: text("parent_id"),
  labelEn: text("label_en").notNull(),
  labelTe: text("label_te"),
  labelHi: text("label_hi"),
  rank: integer("rank").notNull().default(0),
  active: integer("active").notNull().default(1),
  updatedAt: integer("updated_at").notNull(),
});

export const profileBiodata = sqliteTable("profile_biodata", {
  profileId: text("profile_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  fullName: text("full_name"),
  weightKg: integer("weight_kg"),
  complexion: text("complexion"),
  bodyType: text("body_type"),
  disabilityNoteEnc: blob("disability_note_enc", { mode: "buffer" }),
  languagesKnown: text("languages_known"),
  childrenCount: integer("children_count"),
  hobbies: text("hobbies"),
  birthTimePlaceEnc: blob("birth_time_place_enc", { mode: "buffer" }),
  gotraEnc: blob("gotra_enc", { mode: "buffer" }),
  nakshatraEnc: blob("nakshatra_enc", { mode: "buffer" }),
  rashiEnc: blob("rashi_enc", { mode: "buffer" }),
  doshamEnc: blob("dosham_enc", { mode: "buffer" }),
  churchDiocese: text("church_diocese"),
  highestQualificationId: text("highest_qualification_id"),
  institution: text("institution"),
  additionalQualifications: text("additional_qualifications"),
  designation: text("designation"),
  employer: text("employer"),
  employmentType: text("employment_type"),
  workCityId: text("work_city_id"),
  annualIncomeEnc: blob("annual_income_enc", { mode: "buffer" }),
  familyEnc: blob("family_enc", { mode: "buffer" }),
  familyContactPhoneEnc: blob("family_contact_phone_enc", { mode: "buffer" }),
  alternatePhoneEnc: blob("alternate_phone_enc", { mode: "buffer" }),
  addressEnc: blob("address_enc", { mode: "buffer" }),
  submittedAt: integer("submitted_at"),
  reviewedAt: integer("reviewed_at"),
  reviewedBy: text("reviewed_by").references(() => staffUsers.id),
  pendingChangesEnc: blob("pending_changes_enc", { mode: "buffer" }),
  updatedAt: integer("updated_at").notNull(),
});

export const partnerPreferences = sqliteTable("partner_preferences", {
  profileId: text("profile_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  ageMin: integer("age_min").notNull(),
  ageMax: integer("age_max").notNull(),
  heightMinCm: integer("height_min_cm"),
  heightMaxCm: integer("height_max_cm"),
  maritalStatuses: text("marital_statuses").notNull(),
  religionIds: text("religion_ids"),
  casteIds: text("caste_ids"),
  denominationIds: text("denomination_ids"),
  educationMinRank: integer("education_min_rank"),
  occupationIds: text("occupation_ids"),
  stateIds: text("state_ids"),
  cityIds: text("city_ids"),
  diets: text("diets"),
  strictFlags: text("strict_flags").notNull(),
  otherExpectations: text("other_expectations"),
  updatedAt: integer("updated_at").notNull(),
});

export const profileVisibility = sqliteTable(
  "profile_visibility",
  {
    profileId: text("profile_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    fieldGroup: text("field_group").notNull(),
    level: text("level").notNull().default("staff_only"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.fieldGroup] })],
);

export const intakeDrafts = sqliteTable("intake_drafts", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  profileId: text("profile_id").references(() => profiles.id, { onDelete: "cascade" }),
  step: integer("step").notNull().default(1),
  dataEnc: blob("data_enc", { mode: "buffer" }).notNull(),
  updatedAt: integer("updated_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const callbackRequests = sqliteTable("callback_requests", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => cases.id, { onDelete: "cascade" }),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  windowStart: integer("window_start").notNull(),
  windowEnd: integer("window_end").notNull(),
  createdAt: integer("created_at").notNull(),
  handledAt: integer("handled_at"),
  handledBy: text("handled_by").references(() => staffUsers.id),
});

export const docSequences = sqliteTable(
  "doc_sequences",
  {
    kind: text("kind").notNull(),
    fy: text("fy").notNull(),
    nextNo: integer("next_no").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.kind, t.fy] })],
);

export const photos = sqliteTable("photos", {
  id: text("id").primaryKey(),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  fileKey: text("file_key").notNull().unique(),
  wrappedDek: blob("wrapped_dek", { mode: "buffer" }).notNull(),
  sha256: blob("sha256", { mode: "buffer" }).notNull(),
  phash: integer("phash").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  bytes: integer("bytes").notNull(),
  mime: text("mime").notNull(),
  variants: text("variants").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  isPrimary: integer("is_primary").notNull().default(0),
  moderationStatus: text("moderation_status").notNull().default("pending"),
  moderatedBy: text("moderated_by").references(() => staffUsers.id),
  moderatedAt: integer("moderated_at"),
  rejectionReason: text("rejection_reason"),
  rightsDeclaredAt: integer("rights_declared_at").notNull(),
  createdAt: integer("created_at").notNull(),
  deletedAt: integer("deleted_at"),
});

export const photoHashBands = sqliteTable(
  "photo_hash_bands",
  {
    photoId: text("photo_id")
      .notNull()
      .references(() => photos.id, { onDelete: "cascade" }),
    band: integer("band").notNull(),
    value: integer("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.band, t.value, t.photoId] })],
);

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  fileKey: text("file_key").notNull().unique(),
  wrappedDek: blob("wrapped_dek", { mode: "buffer" }).notNull(),
  originalSha256: blob("original_sha256", { mode: "buffer" }).notNull(),
  pageCount: integer("page_count").notNull().default(1),
  pagesJson: text("pages_json").notNull(),
  avStatus: text("av_status").notNull().default("pending"),
  avEngine: text("av_engine").notNull(),
  moderationStatus: text("moderation_status").notNull().default("pending"),
  moderatedBy: text("moderated_by").references(() => staffUsers.id),
  moderatedAt: integer("moderated_at"),
  rejectionReason: text("rejection_reason"),
  rightsDeclaredAt: integer("rights_declared_at").notNull(),
  createdAt: integer("created_at").notNull(),
  deletedAt: integer("deleted_at"),
});

export const suggestions = sqliteTable("suggestions", {
  id: text("id").primaryKey(),
  caseId: text("case_id")
    .notNull()
    .references(() => cases.id, { onDelete: "cascade" }),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  candidateProfileId: text("candidate_profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  candidateCaseId: text("candidate_case_id")
    .notNull()
    .references(() => cases.id, { onDelete: "cascade" }),
  score: integer("score").notNull(),
  scoreBreakdown: text("score_breakdown").notNull(),
  algorithmVersion: text("algorithm_version").notNull(),
  status: text("status").notNull().default("proposed"),
  approvedBy: text("approved_by").references(() => staffUsers.id),
  sentAt: integer("sent_at"),
  respondedAt: integer("responded_at"),
  createdAt: integer("created_at").notNull(),
});

export const introductions = sqliteTable("introductions", {
  id: text("id").primaryKey(),
  suggestionId: text("suggestion_id")
    .notNull()
    .unique()
    .references(() => suggestions.id, { onDelete: "cascade" }),
  aProfileId: text("a_profile_id")
    .notNull()
    .references(() => profiles.id),
  bProfileId: text("b_profile_id")
    .notNull()
    .references(() => profiles.id),
  aCaseId: text("a_case_id")
    .notNull()
    .references(() => cases.id),
  bCaseId: text("b_case_id")
    .notNull()
    .references(() => cases.id),
  pairKey: text("pair_key").notNull().unique(),
  state: text("state").notNull().default("flagged"),
  aConsentId: text("a_consent_id").references(() => consentRecords.id),
  bConsentId: text("b_consent_id").references(() => consentRecords.id),
  detailsSharedAt: integer("details_shared_at"),
  sharedBy: text("shared_by").references(() => staffUsers.id),
  closeReason: text("close_reason"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  closedAt: integer("closed_at"),
});

export const meetings = sqliteTable("meetings", {
  id: text("id").primaryKey(),
  introductionId: text("introduction_id")
    .notNull()
    .references(() => introductions.id, { onDelete: "cascade" }),
  scheduledAt: integer("scheduled_at").notNull(),
  mode: text("mode").notNull(),
  locationNoteEnc: blob("location_note_enc", { mode: "buffer" }),
  arrangedBy: text("arranged_by")
    .notNull()
    .references(() => staffUsers.id),
  status: text("status").notNull().default("scheduled"),
  aOutcome: text("a_outcome"),
  bOutcome: text("b_outcome"),
  outcomeNotesEnc: blob("outcome_notes_enc", { mode: "buffer" }),
  followUpAt: integer("follow_up_at"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const duplicateFlags = sqliteTable("duplicate_flags", {
  id: text("id").primaryKey(),
  profileId: text("profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  otherProfileId: text("other_profile_id")
    .notNull()
    .references(() => profiles.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  distance: integer("distance"),
  status: text("status").notNull().default("open"),
  reviewedBy: text("reviewed_by").references(() => staffUsers.id),
  createdAt: integer("created_at").notNull(),
});

export const notificationTemplates = sqliteTable("notification_templates", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  channel: text("channel").notNull(),
  dltTemplateId: text("dlt_template_id"),
  body: text("body").notNull(),
  allowedVars: text("allowed_vars").notNull(),
  version: integer("version").notNull().default(1),
  active: integer("active").notNull().default(1),
});

export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(),
  accountId: text("account_id").references(() => accounts.id, { onDelete: "cascade" }),
  templateKey: text("template_key").notNull(),
  channel: text("channel").notNull(),
  vars: text("vars").notNull(),
  status: text("status").notNull().default("queued"),
  providerMessageId: text("provider_message_id"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: integer("next_attempt_at").notNull(),
  errorCode: text("error_code"),
  createdAt: integer("created_at").notNull(),
  sentAt: integer("sent_at"),
  deliveredAt: integer("delivered_at"),
  readAt: integer("read_at"),
});

export const notificationPreferences = sqliteTable(
  "notification_preferences",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(),
    category: text("category").notNull(),
    optedOutAt: integer("opted_out_at"),
  },
  (t) => [primaryKey({ columns: [t.accountId, t.channel, t.category] })],
);

export const webhookEvents = sqliteTable("webhook_events", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  eventId: text("event_id").notNull(),
  receivedAt: integer("received_at").notNull(),
  processedAt: integer("processed_at"),
});

export const profileSearchMap = sqliteTable("profile_search_map", {
  profileId: text("profile_id")
    .primaryKey()
    .references(() => profiles.id, { onDelete: "cascade" }),
  ftsRowid: integer("fts_rowid").notNull().unique(),
});

export const privacyRequests = sqliteTable("privacy_requests", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id),
  profileId: text("profile_id").references(() => profiles.id),
  kind: text("kind").notNull(),
  detailsEnc: blob("details_enc", { mode: "buffer" }),
  status: text("status").notNull().default("requested"),
  legalHoldReason: text("legal_hold_reason"),
  requestedAt: integer("requested_at").notNull(),
  completedAt: integer("completed_at"),
  handledBy: text("handled_by").references(() => staffUsers.id),
});

export const dataExports = sqliteTable("data_exports", {
  id: text("id").primaryKey(),
  privacyRequestId: text("privacy_request_id")
    .notNull()
    .references(() => privacyRequests.id, { onDelete: "cascade" }),
  fileKey: text("file_key").notNull(),
  wrappedDek: blob("wrapped_dek", { mode: "buffer" }).notNull(),
  expiresAt: integer("expires_at").notNull(),
  downloadedAt: integer("downloaded_at"),
});

export const retentionRuns = sqliteTable("retention_runs", {
  id: text("id").primaryKey(),
  jobKey: text("job_key").notNull(),
  mode: text("mode").notNull(),
  previewRunId: text("preview_run_id"),
  startedBy: text("started_by").references(() => staffUsers.id),
  startedAt: integer("started_at").notNull(),
  finishedAt: integer("finished_at"),
  candidateCount: integer("candidate_count").notNull().default(0),
  affectedCount: integer("affected_count").notNull().default(0),
  report: text("report").notNull(),
});

export const eventEnquiries = sqliteTable("event_enquiries", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phoneHash: blob("phone_hash", { mode: "buffer" }).notNull(),
  phoneEnc: blob("phone_enc", { mode: "buffer" }).notNull(),
  emailEnc: blob("email_enc", { mode: "buffer" }),
  eventType: text("event_type").notNull(),
  eventDate: text("event_date"),
  city: text("city"),
  messageEnc: blob("message_enc", { mode: "buffer" }).notNull(),
  consentAt: integer("consent_at").notNull(),
  status: text("status").notNull().default("new"),
  assignedTo: text("assigned_to").references(() => staffUsers.id),
  notesEnc: blob("notes_enc", { mode: "buffer" }),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  ipHash: blob("ip_hash", { mode: "buffer" }).notNull(),
});

export const contactMessages = sqliteTable("contact_messages", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  phoneHash: blob("phone_hash", { mode: "buffer" }).notNull(),
  phoneEnc: blob("phone_enc", { mode: "buffer" }).notNull(),
  emailEnc: blob("email_enc", { mode: "buffer" }),
  topic: text("topic").notNull(),
  messageEnc: blob("message_enc", { mode: "buffer" }).notNull(),
  consentAt: integer("consent_at").notNull(),
  status: text("status").notNull().default("new"),
  assignedTo: text("assigned_to").references(() => staffUsers.id),
  notesEnc: blob("notes_enc", { mode: "buffer" }),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  ipHash: blob("ip_hash", { mode: "buffer" }).notNull(),
});

export const contentPages = sqliteTable("content_pages", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull(),
  locale: text("locale").notNull().default("en"),
  title: text("title").notNull(),
  bodyMd: text("body_md").notNull(),
  status: text("status").notNull().default("draft"),
  updatedBy: text("updated_by").references(() => staffUsers.id),
  updatedAt: integer("updated_at").notNull(),
});

export const faqItems = sqliteTable("faq_items", {
  id: text("id").primaryKey(),
  locale: text("locale").notNull().default("en"),
  category: text("category").notNull().default("general"),
  question: text("question").notNull(),
  answerMd: text("answer_md").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  published: integer("published").notNull().default(0),
  updatedBy: text("updated_by").references(() => staffUsers.id),
  updatedAt: integer("updated_at").notNull(),
});

export const successStories = sqliteTable("success_stories", {
  id: text("id").primaryKey(),
  locale: text("locale").notNull().default("en"),
  title: text("title").notNull(),
  summaryMd: text("summary_md").notNull(),
  consentEvidenceRef: text("consent_evidence_ref").notNull(),
  published: integer("published").notNull().default(0),
  updatedBy: text("updated_by").references(() => staffUsers.id),
  updatedAt: integer("updated_at").notNull(),
});

export const emailVerificationTokens = sqliteTable("email_verification_tokens", {
  id: text("id").primaryKey(),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  emailHash: blob("email_hash", { mode: "buffer" }).notNull(),
  emailEnc: blob("email_enc", { mode: "buffer" }).notNull(),
  tokenHash: blob("token_hash", { mode: "buffer" }).notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  consumedAt: integer("consumed_at"),
  createdAt: integer("created_at").notNull(),
});
