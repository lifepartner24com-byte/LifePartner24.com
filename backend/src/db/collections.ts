import type {
  Collection,
  Db,
  DeleteOptions,
  DeleteResult,
  Document,
  Filter,
  FindOneAndUpdateOptions,
  FindOptions,
  InsertManyResult,
  InsertOneOptions,
  InsertOneResult,
  OptionalUnlessRequiredId,
  UpdateFilter,
  UpdateOptions,
  UpdateResult,
  WithId,
} from "mongodb";
import { getActiveSession } from "./client";
import type {
  AccountDoc,
  AuditLogDoc,
  CacheVersionDoc,
  CallLogDoc,
  CallbackRequestDoc,
  CaseDoc,
  CaseTransitionDoc,
  ConsentRecordDoc,
  ContactMessageDoc,
  ContentPageDoc,
  DataExportDoc,
  DocSequenceDoc,
  DocumentDoc,
  DuplicateFlagDoc,
  EmailVerificationTokenDoc,
  EventEnquiryDoc,
  FaqItemDoc,
  IntakeDraftDoc,
  IntroductionDoc,
  LookupItemDoc,
  MeetingDoc,
  MemberSessionDoc,
  MigrationDoc,
  NotificationDoc,
  NotificationPreferenceDoc,
  NotificationTemplateDoc,
  OtpChallengeDoc,
  PartnerPreferenceDoc,
  PasswordResetTokenDoc,
  PaymentLedgerEntryDoc,
  PhotoDoc,
  PhotoHashBandDoc,
  PlanDoc,
  PrivacyRequestDoc,
  ProfileBiodataDoc,
  ProfileDoc,
  ProfileSearchDoc,
  ProfileShortlistDoc,
  ProfileViewDoc,
  ProfileVisibilityDoc,
  RateLimitCounterDoc,
  RefundDoc,
  RetentionRunDoc,
  RiskFlagDoc,
  RoleDoc,
  SettingDoc,
  StaffAlertDoc,
  StaffRecoveryCodeDoc,
  StaffSessionDoc,
  StaffUserDoc,
  StaffUserRoleDoc,
  SuccessStoryDoc,
  SuggestionDoc,
  WebhookEventDoc,
  InvoiceDoc,
} from "./types";

export class ImmutabilityViolationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImmutabilityViolationError";
  }
}

/**
 * Session-aware collection wrapper that automatically passes the active AsyncLocalStorage
 * transaction ClientSession when one is active.
 */
export class SessionCollection<T extends Document> {
  constructor(protected readonly col: Collection<T>) {}

  get raw(): Collection<T> {
    return this.col;
  }

  async findOne(filter: Filter<T>, options?: FindOptions<T>): Promise<WithId<T> | null> {
    const session = getActiveSession();
    return this.col.findOne(filter, { ...options, session: options?.session ?? session });
  }

  find(filter: Filter<T> = {}, options?: FindOptions<T>) {
    const session = getActiveSession();
    return this.col.find(filter, { ...options, session: options?.session ?? session });
  }

  async findAll(filter: Filter<T> = {}, options?: FindOptions<T>): Promise<WithId<T>[]> {
    return this.find(filter, options).toArray();
  }

  async countDocuments(filter: Filter<T> = {}): Promise<number> {
    const session = getActiveSession();
    return this.col.countDocuments(filter, { session });
  }

  async insertOne(
    doc: OptionalUnlessRequiredId<T>,
    options?: InsertOneOptions,
  ): Promise<InsertOneResult<T>> {
    const session = getActiveSession();
    return this.col.insertOne(doc, { ...options, session: options?.session ?? session });
  }

  async insertMany(docs: OptionalUnlessRequiredId<T>[]): Promise<InsertManyResult<T>> {
    if (docs.length === 0) {
      return { acknowledged: true, insertedCount: 0, insertedIds: {} };
    }
    const session = getActiveSession();
    return this.col.insertMany(docs, { session });
  }

  async updateOne(
    filter: Filter<T>,
    update: UpdateFilter<T> | Partial<T>,
    options?: UpdateOptions,
  ): Promise<UpdateResult<T>> {
    const session = getActiveSession();
    return this.col.updateOne(filter, update, { ...options, session: options?.session ?? session });
  }

  async updateMany(
    filter: Filter<T>,
    update: UpdateFilter<T>,
    options?: UpdateOptions,
  ): Promise<UpdateResult<T>> {
    const session = getActiveSession();
    return this.col.updateMany(filter, update, { ...options, session: options?.session ?? session });
  }

  async findOneAndUpdate(
    filter: Filter<T>,
    update: UpdateFilter<T>,
    options?: FindOneAndUpdateOptions,
  ): Promise<WithId<T> | null> {
    const session = getActiveSession();
    return this.col.findOneAndUpdate(filter, update, {
      ...options,
      session: options?.session ?? session,
    });
  }

  async deleteOne(filter: Filter<T>, options?: DeleteOptions): Promise<DeleteResult> {
    const session = getActiveSession();
    return this.col.deleteOne(filter, { ...options, session: options?.session ?? session });
  }

  async deleteMany(filter: Filter<T>, options?: DeleteOptions): Promise<DeleteResult> {
    const session = getActiveSession();
    return this.col.deleteMany(filter, { ...options, session: options?.session ?? session });
  }
}

/**
 * Enforces append-only semantics (replaces SQLite BEFORE UPDATE / BEFORE DELETE triggers).
 */
export class AppendOnlyCollection<T extends Document> extends SessionCollection<T> {
  constructor(
    col: Collection<T>,
    private readonly collectionName: string,
  ) {
    super(col);
  }

  override async updateOne(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} is append-only`);
  }

  override async updateMany(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} is append-only`);
  }

  override async findOneAndUpdate(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} is append-only`);
  }

  override async deleteOne(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} is append-only`);
  }

  override async deleteMany(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} is append-only`);
  }
}

/**
 * Enforces no-delete and verified-row immutability for payment ledger & refunds.
 */
export class FinancialImmutableCollection<
  T extends {
    status: string;
    amountPaise: number;
    transactionRef: string | null;
    recordedBy: string;
    verifiedBy: string | null;
    verifiedAt: number | null;
    voidReason?: string | null;
    voidedBy?: string | null;
    voidVerifiedBy?: string | null;
  },
> extends SessionCollection<T> {
  constructor(
    col: Collection<T>,
    private readonly collectionName: string,
  ) {
    super(col);
  }

  override async deleteOne(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} cannot be deleted`);
  }

  override async deleteMany(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} cannot be deleted`);
  }

  override async updateOne(
    filter: Filter<T>,
    update: UpdateFilter<T> | Partial<T>,
    options?: UpdateOptions,
  ): Promise<UpdateResult<T>> {
    const existing = await this.findOne(filter);
    if (existing && existing.status === "verified") {
      const setObj =
        "$set" in update && update.$set
          ? (update.$set as Record<string, unknown>)
          : (update as Record<string, unknown>);
      const immutableKeys = [
        "amountPaise",
        "transactionRef",
        "receivedOn",
        "refundedOn",
        "recordedBy",
        "verifiedBy",
        "verifiedAt",
      ];
      for (const k of immutableKeys) {
        if (k in setObj && setObj[k] !== (existing as Record<string, unknown>)[k]) {
          throw new ImmutabilityViolationError(
            `verified ${this.collectionName} core fields are immutable (${k})`,
          );
        }
      }
      if ("status" in setObj && setObj.status !== "verified" && setObj.status !== "voided") {
        throw new ImmutabilityViolationError(
          `verified ${this.collectionName} can only transition to voided`,
        );
      }
      if (setObj.status === "voided") {
        const voidReason = String(setObj.voidReason ?? "").trim();
        if (!voidReason || !setObj.voidedBy || !setObj.voidVerifiedBy) {
          throw new ImmutabilityViolationError(
            `voiding a verified ${this.collectionName} requires voidReason, voidedBy, and voidVerifiedBy`,
          );
        }
      }
    }
    return super.updateOne(filter, update, options);
  }
}

export class NoDeleteCollection<T extends Document> extends SessionCollection<T> {
  constructor(
    col: Collection<T>,
    private readonly collectionName: string,
  ) {
    super(col);
  }

  override async deleteOne(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} cannot be deleted`);
  }

  override async deleteMany(): Promise<never> {
    throw new ImmutabilityViolationError(`${this.collectionName} cannot be deleted`);
  }
}

export function getCollections(db: Db) {
  return {
    accounts: new SessionCollection<AccountDoc>(db.collection("accounts")),
    passwordResetTokens: new SessionCollection<PasswordResetTokenDoc>(
      db.collection("password_reset_tokens"),
    ),
    emailVerificationTokens: new SessionCollection<EmailVerificationTokenDoc>(
      db.collection("email_verification_tokens"),
    ),
    memberSessions: new SessionCollection<MemberSessionDoc>(db.collection("member_sessions")),
    otpChallenges: new SessionCollection<OtpChallengeDoc>(db.collection("otp_challenges")),
    rateLimitCounters: new SessionCollection<RateLimitCounterDoc>(
      db.collection("rate_limit_counters"),
    ),
    staffUsers: new SessionCollection<StaffUserDoc>(db.collection("staff_users")),
    roles: new SessionCollection<RoleDoc>(db.collection("roles")),
    staffUserRoles: new SessionCollection<StaffUserRoleDoc>(db.collection("staff_user_roles")),
    staffSessions: new SessionCollection<StaffSessionDoc>(db.collection("staff_sessions")),
    staffRecoveryCodes: new SessionCollection<StaffRecoveryCodeDoc>(
      db.collection("staff_recovery_codes"),
    ),
    profiles: new SessionCollection<ProfileDoc>(db.collection("profiles")),
    cases: new SessionCollection<CaseDoc>(db.collection("cases")),
    caseTransitions: new AppendOnlyCollection<CaseTransitionDoc>(
      db.collection("case_transitions"),
      "case_transitions",
    ),
    callLogs: new AppendOnlyCollection<CallLogDoc>(db.collection("call_logs"), "call_logs"),
    consentRecords: new AppendOnlyCollection<ConsentRecordDoc>(
      db.collection("consent_records"),
      "consent_records",
    ),
    plans: new SessionCollection<PlanDoc>(db.collection("plans")),
    paymentLedgerEntries: new FinancialImmutableCollection<PaymentLedgerEntryDoc>(
      db.collection("payment_ledger_entries"),
      "payment_ledger_entries",
    ),
    invoices: new NoDeleteCollection<InvoiceDoc>(db.collection("invoices"), "invoices"),
    refunds: new FinancialImmutableCollection<RefundDoc>(db.collection("refunds"), "refunds"),
    riskFlags: new SessionCollection<RiskFlagDoc>(db.collection("risk_flags")),
    staffAlerts: new SessionCollection<StaffAlertDoc>(db.collection("staff_alerts")),
    settings: new SessionCollection<SettingDoc>(db.collection("settings")),
    cacheVersions: new SessionCollection<CacheVersionDoc>(db.collection("cache_versions")),
    auditLog: new AppendOnlyCollection<AuditLogDoc>(db.collection("audit_log"), "audit_log"),
    lookupItems: new SessionCollection<LookupItemDoc>(db.collection("lookup_items")),
    profileBiodata: new SessionCollection<ProfileBiodataDoc>(db.collection("profile_biodata")),
    partnerPreferences: new SessionCollection<PartnerPreferenceDoc>(
      db.collection("partner_preferences"),
    ),
    profileVisibility: new SessionCollection<ProfileVisibilityDoc>(
      db.collection("profile_visibility"),
    ),
    intakeDrafts: new SessionCollection<IntakeDraftDoc>(db.collection("intake_drafts")),
    callbackRequests: new SessionCollection<CallbackRequestDoc>(db.collection("callback_requests")),
    docSequences: new SessionCollection<DocSequenceDoc>(db.collection("doc_sequences")),
    photos: new SessionCollection<PhotoDoc>(db.collection("photos")),
    photoHashBands: new SessionCollection<PhotoHashBandDoc>(db.collection("photo_hash_bands")),
    documents: new SessionCollection<DocumentDoc>(db.collection("documents")),
    suggestions: new SessionCollection<SuggestionDoc>(db.collection("suggestions")),
    introductions: new SessionCollection<IntroductionDoc>(db.collection("introductions")),
    meetings: new SessionCollection<MeetingDoc>(db.collection("meetings")),
    duplicateFlags: new SessionCollection<DuplicateFlagDoc>(db.collection("duplicate_flags")),
    notificationTemplates: new SessionCollection<NotificationTemplateDoc>(
      db.collection("notification_templates"),
    ),
    notifications: new SessionCollection<NotificationDoc>(db.collection("notifications")),
    notificationPreferences: new SessionCollection<NotificationPreferenceDoc>(
      db.collection("notification_preferences"),
    ),
    webhookEvents: new SessionCollection<WebhookEventDoc>(db.collection("webhook_events")),
    profileSearch: new SessionCollection<ProfileSearchDoc>(db.collection("profile_search")),
    profileShortlists: new SessionCollection<ProfileShortlistDoc>(
      db.collection("profile_shortlists"),
    ),
    profileViews: new SessionCollection<ProfileViewDoc>(db.collection("profile_views")),
    privacyRequests: new SessionCollection<PrivacyRequestDoc>(db.collection("privacy_requests")),
    dataExports: new SessionCollection<DataExportDoc>(db.collection("data_exports")),
    retentionRuns: new SessionCollection<RetentionRunDoc>(db.collection("retention_runs")),
    eventEnquiries: new SessionCollection<EventEnquiryDoc>(db.collection("event_enquiries")),
    contactMessages: new SessionCollection<ContactMessageDoc>(db.collection("contact_messages")),
    contentPages: new SessionCollection<ContentPageDoc>(db.collection("content_pages")),
    faqItems: new SessionCollection<FaqItemDoc>(db.collection("faq_items")),
    successStories: new SessionCollection<SuccessStoryDoc>(db.collection("success_stories")),
    migrations: new SessionCollection<MigrationDoc>(db.collection("_migrations")),
  };
}
