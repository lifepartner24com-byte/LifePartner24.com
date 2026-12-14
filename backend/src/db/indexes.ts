import type { Db } from "mongodb";

export async function ensureIndexes(db: Db): Promise<void> {
  // accounts
  await db.collection("accounts").createIndexes([
    { key: { phoneHash: 1 }, unique: true, name: "ux_accounts_phone_hash" },
    {
      key: { emailHash: 1 },
      unique: true,
      partialFilterExpression: { emailHash: { $type: "binData" } },
      name: "ux_accounts_email_hash",
    },
    { key: { status: 1, deletedAt: 1 }, name: "ix_accounts_status" },
  ]);

  // password_reset_tokens
  await db.collection("password_reset_tokens").createIndexes([
    { key: { tokenHash: 1 }, unique: true, name: "ux_password_reset_token" },
    { key: { accountId: 1, createdAt: -1 }, name: "ix_password_reset_account" },
  ]);

  // email_verification_tokens
  await db.collection("email_verification_tokens").createIndexes([
    { key: { tokenHash: 1 }, unique: true, name: "ux_email_verif_token" },
    { key: { accountId: 1, createdAt: -1 }, name: "ix_email_verif_account" },
  ]);

  // member_sessions
  await db.collection("member_sessions").createIndexes([
    { key: { tokenHash: 1 }, unique: true, name: "ux_member_sessions_token" },
    {
      key: { accountId: 1 },
      partialFilterExpression: { revokedAt: null },
      name: "ix_member_sessions_account",
    },
  ]);

  // otp_challenges
  await db.collection("otp_challenges").createIndexes([
    { key: { phoneHash: 1, createdAt: 1 }, name: "ix_otp_phone_created" },
    { key: { expiresAt: 1 }, name: "ix_otp_expires" },
  ]);

  // rate_limit_counters
  await db.collection("rate_limit_counters").createIndexes([
    { key: { bucketKey: 1, windowStart: 1 }, unique: true, name: "ux_rate_limit_bucket" },
    { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: "ttl_rate_limit" },
  ]);

  // staff_users (single admin constraint enforced by singletonSlot=1 unique index)
  await db.collection("staff_users").createIndexes([
    { key: { singletonSlot: 1 }, unique: true, name: "ux_single_admin_only" },
    { key: { username: 1 }, unique: true, name: "ux_staff_username" },
  ]);

  // roles & staff_user_roles
  await db.collection("roles").createIndex({ key: 1 }, { unique: true, name: "ux_roles_key" });
  await db.collection("staff_user_roles").createIndex(
    { staffUserId: 1, roleId: 1 },
    { unique: true, name: "ux_staff_user_roles" },
  );

  // staff_sessions & recovery codes
  await db.collection("staff_sessions").createIndexes([
    { key: { tokenHash: 1 }, unique: true, name: "ux_staff_sessions_token" },
    { key: { staffUserId: 1 }, name: "ix_staff_sessions_user" },
  ]);
  await db.collection("staff_recovery_codes").createIndex(
    { staffUserId: 1, usedAt: 1 },
    { name: "ix_staff_recovery_codes" },
  );

  // profiles
  await db.collection("profiles").createIndexes([
    {
      key: { accountId: 1 },
      partialFilterExpression: { deletedAt: null },
      name: "ix_profiles_account",
    },
    { key: { dupKeyHash: 1 }, name: "ix_profiles_dupkey" },
    {
      key: { gender: 1, religionId: 1, maritalStatus: 1, birthYm: 1 },
      partialFilterExpression: { isMatchable: 1 },
      name: "ix_profiles_match",
    },
    {
      key: { gender: 1, casteId: 1, birthYm: 1 },
      partialFilterExpression: { isMatchable: 1 },
      name: "ix_profiles_match_caste",
    },
    {
      key: { gender: 1, denominationId: 1, birthYm: 1 },
      partialFilterExpression: { isMatchable: 1 },
      name: "ix_profiles_match_denom",
    },
    {
      key: { gender: 1, cityId: 1, birthYm: 1 },
      partialFilterExpression: { isMatchable: 1 },
      name: "ix_profiles_match_city",
    },
    {
      key: { isMatchable: 1, showcasePublic: 1, updatedAt: -1 },
      partialFilterExpression: { deletedAt: null, pausedAt: null },
      name: "ix_profiles_showcase",
    },
  ]);

  // cases
  await db.collection("cases").createIndexes([
    { key: { refCode: 1 }, unique: true, name: "ux_cases_ref_code" },
    {
      key: { profileId: 1 },
      unique: true,
      partialFilterExpression: { state: { $in: [
        "Submitted",
        "DeskCallPending",
        "Called",
        "VerificationFailed",
        "ConsentRefused",
        "Withdrawn",
        "Stage2Open",
        "BiodataSubmitted",
        "ChangesRequested",
        "LawyerReview",
        "PaymentPending",
        "Active",
        "Paused",
        "Matched",
      ] } },
      name: "ux_cases_open_profile",
    },
    { key: { accountId: 1, createdAt: 1 }, name: "ix_cases_account" },
    { key: { state: 1, updatedAt: 1 }, name: "ix_cases_state_updated" },
    { key: { assignedDeskId: 1, state: 1, nextCallbackAt: 1 }, name: "ix_cases_desk_assigned" },
    { key: { assignedMatchmakerId: 1, state: 1, updatedAt: 1 }, name: "ix_cases_mm_assigned" },
    { key: { slaDueAt: 1 }, name: "ix_cases_sla" },
    { key: { membershipExpiresAt: 1 }, name: "ix_cases_expiry" },
  ]);

  // case_transitions, call_logs, consent_records
  await db.collection("case_transitions").createIndex(
    { caseId: 1, createdAt: 1 },
    { name: "ix_case_transitions_case" },
  );
  await db.collection("call_logs").createIndexes([
    { key: { caseId: 1, startedAt: -1 }, name: "ix_call_logs_case" },
    { key: { staffUserId: 1, startedAt: 1 }, name: "ix_call_logs_staff" },
  ]);
  await db.collection("consent_records").createIndex(
    { profileId: 1, consentType: 1, scopeRef: 1, createdAt: -1 },
    { name: "ix_consents_lookup" },
  );

  // plans, payment_ledger_entries, invoices, refunds
  await db.collection("plans").createIndex({ key: 1 }, { unique: true, name: "ux_plans_key" });
  await db.collection("payment_ledger_entries").createIndexes([
    {
      key: { receiptNo: 1 },
      unique: true,
      partialFilterExpression: { receiptNo: { $type: "string" } },
      name: "ux_ledger_receipt_no",
    },
    {
      key: { mode: 1, transactionRef: 1 },
      unique: true,
      partialFilterExpression: {
        transactionRef: { $type: "string" },
        status: { $in: ["recorded", "verified"] },
      },
      name: "ux_ledger_ref",
    },
    { key: { caseId: 1, status: 1 }, name: "ix_ledger_case" },
    { key: { status: 1, receivedOn: 1 }, name: "ix_ledger_status_date" },
  ]);
  await db.collection("invoices").createIndexes([
    { key: { ledgerEntryId: 1 }, unique: true, name: "ux_invoices_ledger" },
    { key: { invoiceNo: 1 }, unique: true, name: "ux_invoices_no" },
  ]);
  await db.collection("refunds").createIndexes([
    {
      key: { creditNoteNo: 1 },
      unique: true,
      partialFilterExpression: { creditNoteNo: { $type: "string" } },
      name: "ux_refunds_credit_note",
    },
    { key: { ledgerEntryId: 1 }, name: "ix_refunds_ledger" },
  ]);

  // staff_alerts, risk_flags, audit_log, lookup_items
  await db.collection("staff_alerts").createIndex(
    { targetRole: 1, createdAt: 1 },
    { partialFilterExpression: { acknowledgedAt: null }, name: "ix_staff_alerts_open" },
  );
  await db.collection("risk_flags").createIndex({ accountId: 1, status: 1 }, { name: "ix_risk_flags" });
  await db.collection("audit_log").createIndexes([
    { key: { id: 1 }, unique: true, name: "ux_audit_id" },
    { key: { entityType: 1, entityId: 1, at: 1 }, name: "ix_audit_entity" },
    { key: { actorId: 1, at: 1 }, name: "ix_audit_actor" },
    { key: { action: 1, at: 1 }, name: "ix_audit_action" },
  ]);
  await db.collection("lookup_items").createIndex(
    { listKey: 1, active: 1, rank: 1 },
    { name: "ix_lookup_list" },
  );

  // profile_visibility, intake_drafts, callback_requests
  await db.collection("profile_visibility").createIndex(
    { profileId: 1, fieldGroup: 1 },
    { unique: true, name: "ux_profile_visibility" },
  );
  await db.collection("intake_drafts").createIndexes([
    { key: { accountId: 1, updatedAt: -1 }, name: "ix_intake_drafts_account" },
    { key: { updatedAt: 1 }, name: "ix_intake_drafts_updated" },
  ]);
  await db.collection("callback_requests").createIndex(
    { caseId: 1, createdAt: -1 },
    { name: "ix_callbacks_case" },
  );

  // photos, photo_hash_bands, documents
  await db.collection("photos").createIndexes([
    { key: { fileKey: 1 }, unique: true, name: "ux_photos_file_key" },
    { key: { profileId: 1, deletedAt: 1, sortOrder: 1 }, name: "ix_photos_profile" },
  ]);
  await db.collection("photo_hash_bands").createIndexes([
    { key: { band: 1, value: 1, photoId: 1 }, unique: true, name: "ux_photo_hash_bands" },
    { key: { photoId: 1 }, name: "ix_photo_hash_bands_photo" },
  ]);
  await db.collection("documents").createIndexes([
    { key: { fileKey: 1 }, unique: true, name: "ux_documents_file_key" },
    { key: { profileId: 1, deletedAt: 1 }, name: "ix_documents_profile" },
  ]);

  // suggestions, introductions, meetings, duplicate_flags
  await db.collection("suggestions").createIndexes([
    { key: { caseId: 1, status: 1 }, name: "ix_suggestions_case" },
    { key: { profileId: 1, candidateProfileId: 1 }, name: "ix_suggestions_pair" },
  ]);
  await db.collection("introductions").createIndexes([
    { key: { suggestionId: 1 }, unique: true, name: "ux_intro_suggestion" },
    { key: { pairKey: 1 }, unique: true, name: "ux_intro_pair" },
    { key: { aCaseId: 1, bCaseId: 1, state: 1 }, name: "ix_intro_cases" },
    { key: { state: 1, updatedAt: 1 }, name: "ix_intro_state_updated" },
    {
      key: { updatedAt: 1 },
      partialFilterExpression: {
        state: { $in: ["flagged", "b_contacted", "consented", "shared", "meeting"] },
      },
      name: "ix_intro_open",
    },
  ]);
  await db.collection("meetings").createIndex(
    { introductionId: 1, scheduledAt: 1 },
    { name: "ix_meetings_intro" },
  );
  await db.collection("duplicate_flags").createIndex(
    { profileId: 1, status: 1 },
    { name: "ix_dup_flags_profile" },
  );

  // notifications & templates & preferences & webhooks
  await db.collection("notification_templates").createIndex(
    { key: 1 },
    { unique: true, name: "ux_notif_tpl_key" },
  );
  await db.collection("notifications").createIndexes([
    { key: { accountId: 1, channel: 1, createdAt: -1 }, name: "ix_notifications_account" },
    { key: { status: 1, nextAttemptAt: 1 }, name: "ix_notifications_queue" },
  ]);
  await db.collection("notification_preferences").createIndex(
    { accountId: 1, channel: 1, category: 1 },
    { unique: true, name: "ux_notif_pref" },
  );
  await db.collection("webhook_events").createIndex(
    { provider: 1, eventId: 1 },
    { unique: true, name: "ux_webhook_event" },
  );

  // profile_search (replaces SQLite FTS5)
  await db.collection("profile_search").createIndexes([
    { key: { profileId: 1 }, unique: true, name: "ux_profile_search_profile" },
    { key: { subjectName: "text", refCode: "text", searchTokens: "text" }, name: "tx_profile_search" },
  ]);

  // privacy, enquiries, contact, cms
  await db.collection("privacy_requests").createIndex(
    { status: 1, requestedAt: 1 },
    { name: "ix_privacy_requests" },
  );
  await db.collection("event_enquiries").createIndex(
    { status: 1, createdAt: 1 },
    { name: "ix_enquiries_status" },
  );
  await db.collection("contact_messages").createIndex(
    { status: 1, createdAt: 1 },
    { name: "ix_contact_status" },
  );
  await db.collection("content_pages").createIndex(
    { slug: 1, locale: 1 },
    { unique: true, name: "ux_content_pages_slug_locale" },
  );
  await db.collection("faq_items").createIndex(
    { locale: 1, published: 1, sortOrder: 1 },
    { name: "ix_faq_items" },
  );
  await db.collection("success_stories").createIndex(
    { locale: 1, published: 1, updatedAt: -1 },
    { name: "ix_success_stories" },
  );

  await db.collection("profile_shortlists").createIndexes([
    { key: { profileId: 1, targetProfileId: 1 }, unique: true, name: "ux_profile_shortlist" },
    { key: { accountId: 1 }, name: "ix_profile_shortlist_account" },
  ]);

  await db.collection("profile_views").createIndexes([
    { key: { viewerProfileId: 1, targetProfileId: 1 }, unique: true, name: "ux_profile_view" },
    { key: { targetProfileId: 1, viewedAt: -1 }, name: "ix_profile_views_target" },
  ]);
}
