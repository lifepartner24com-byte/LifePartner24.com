-- Lifepartner24 Phase 3A Schema Extensions (State Machine, Consents, Uploads, Matching, Notifications, Indexes)

ALTER TABLE profiles ADD COLUMN sub_caste_id TEXT NULL;
ALTER TABLE profiles ADD COLUMN community_other TEXT NULL;
ALTER TABLE profiles ADD COLUMN education_level_id TEXT NULL;
ALTER TABLE profiles ADD COLUMN education_summary TEXT NULL;
ALTER TABLE profiles ADD COLUMN occupation_id TEXT NULL;
ALTER TABLE profiles ADD COLUMN occupation_summary TEXT NULL;
ALTER TABLE profiles ADD COLUMN mother_tongue_id TEXT NULL;
ALTER TABLE profiles ADD COLUMN height_cm INTEGER NULL CHECK (height_cm IS NULL OR (height_cm BETWEEN 120 AND 230));
ALTER TABLE profiles ADD COLUMN diet TEXT NULL CHECK (diet IS NULL OR diet IN ('veg','non_veg','eggetarian','vegan','jain'));
ALTER TABLE profiles ADD COLUMN smoking TEXT NULL CHECK (smoking IS NULL OR smoking IN ('no','occasionally','yes'));
ALTER TABLE profiles ADD COLUMN drinking TEXT NULL CHECK (drinking IS NULL OR drinking IN ('no','occasionally','yes'));
ALTER TABLE profiles ADD COLUMN preferred_call_window TEXT NULL;
ALTER TABLE profiles ADD COLUMN call_language TEXT NULL;

ALTER TABLE cases ADD COLUMN checklist TEXT NULL;
ALTER TABLE cases ADD COLUMN stage2_opened_at INTEGER NULL;
ALTER TABLE cases ADD COLUMN activated_at INTEGER NULL;
ALTER TABLE cases ADD COLUMN membership_expires_at INTEGER NULL;

CREATE TABLE IF NOT EXISTS lookup_items (
  id TEXT PRIMARY KEY,
  list_key TEXT NOT NULL CHECK (list_key IN (
    'religion','caste','sub_caste','denomination','education_level',
    'occupation','state','city','mother_tongue','language',
    'nakshatra','rashi','complexion','body_type','employment_type'
  )),
  parent_id TEXT NULL REFERENCES lookup_items(id),
  label_en TEXT NOT NULL,
  label_te TEXT NULL,
  label_hi TEXT NULL,
  rank INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_lookup_item ON lookup_items(list_key, COALESCE(parent_id, ''), label_en);
CREATE INDEX IF NOT EXISTS ix_lookup_list ON lookup_items(list_key, parent_id, rank) WHERE active = 1;

CREATE TABLE IF NOT EXISTS profile_biodata (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  full_name TEXT NULL,
  weight_kg INTEGER NULL,
  complexion TEXT NULL,
  body_type TEXT NULL,
  disability_note_enc BLOB NULL,
  languages_known TEXT NULL,
  children_count INTEGER NULL,
  hobbies TEXT NULL,
  birth_time_place_enc BLOB NULL,
  gotra_enc BLOB NULL,
  nakshatra_enc BLOB NULL,
  rashi_enc BLOB NULL,
  dosham_enc BLOB NULL,
  church_diocese TEXT NULL,
  highest_qualification_id TEXT NULL,
  institution TEXT NULL,
  additional_qualifications TEXT NULL,
  designation TEXT NULL,
  employer TEXT NULL,
  employment_type TEXT NULL,
  work_city_id TEXT NULL,
  annual_income_enc BLOB NULL,
  family_enc BLOB NULL,
  family_contact_phone_enc BLOB NULL,
  alternate_phone_enc BLOB NULL,
  address_enc BLOB NULL,
  submitted_at INTEGER NULL,
  reviewed_at INTEGER NULL,
  reviewed_by TEXT NULL REFERENCES staff_users(id),
  pending_changes_enc BLOB NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS partner_preferences (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  age_min INTEGER NOT NULL,
  age_max INTEGER NOT NULL,
  height_min_cm INTEGER NULL,
  height_max_cm INTEGER NULL,
  marital_statuses TEXT NOT NULL,
  religion_ids TEXT NULL,
  caste_ids TEXT NULL,
  denomination_ids TEXT NULL,
  education_min_rank INTEGER NULL,
  occupation_ids TEXT NULL,
  state_ids TEXT NULL,
  city_ids TEXT NULL,
  diets TEXT NULL,
  strict_flags TEXT NOT NULL,
  other_expectations TEXT NULL,
  updated_at INTEGER NOT NULL,
  CHECK (age_min >= 18 AND age_max <= 80 AND age_min <= age_max)
);

CREATE TABLE IF NOT EXISTS profile_visibility (
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  field_group TEXT NOT NULL CHECK (field_group IN ('religion','caste','horoscope','income','family','photos','contact')),
  level TEXT NOT NULL DEFAULT 'staff_only' CHECK (level IN ('staff_only','share_on_mutual_consent','after_mutual_consent')),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (profile_id, field_group)
);

CREATE TABLE IF NOT EXISTS intake_drafts (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  profile_id TEXT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  step INTEGER NOT NULL DEFAULT 1,
  data_enc BLOB NOT NULL,
  updated_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_drafts_updated ON intake_drafts(updated_at);

CREATE TABLE IF NOT EXISTS callback_requests (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  window_start INTEGER NOT NULL,
  window_end INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  handled_at INTEGER NULL,
  handled_by TEXT NULL REFERENCES staff_users(id)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_callback_open ON callback_requests(case_id) WHERE handled_at IS NULL;

CREATE TABLE IF NOT EXISTS doc_sequences (
  kind TEXT NOT NULL CHECK (kind IN ('receipt','invoice','credit_note')),
  fy TEXT NOT NULL,
  next_no INTEGER NOT NULL DEFAULT 1 CHECK (next_no >= 1),
  PRIMARY KEY (kind, fy)
);

CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  file_key TEXT NOT NULL UNIQUE,
  wrapped_dek BLOB NOT NULL,
  sha256 BLOB NOT NULL,
  phash INTEGER NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  mime TEXT NOT NULL CHECK (mime IN ('image/webp','image/avif')),
  variants TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0,1)),
  moderation_status TEXT NOT NULL DEFAULT 'pending' CHECK (moderation_status IN ('pending','approved','rejected')),
  moderated_by TEXT NULL REFERENCES staff_users(id),
  moderated_at INTEGER NULL,
  rejection_reason TEXT NULL,
  rights_declared_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER NULL
);
CREATE INDEX IF NOT EXISTS ix_photos_profile ON photos(profile_id, sort_order) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_photos_moderation ON photos(created_at) WHERE moderation_status = 'pending' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_photos_sha ON photos(sha256);

CREATE TABLE IF NOT EXISTS photo_hash_bands (
  photo_id TEXT NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  band INTEGER NOT NULL CHECK (band BETWEEN 0 AND 3),
  value INTEGER NOT NULL,
  PRIMARY KEY (band, value, photo_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('biodata_pdf','horoscope')),
  file_key TEXT NOT NULL UNIQUE,
  wrapped_dek BLOB NOT NULL,
  original_sha256 BLOB NOT NULL,
  page_count INTEGER NOT NULL DEFAULT 1,
  pages_json TEXT NOT NULL,
  av_status TEXT NOT NULL DEFAULT 'pending' CHECK (av_status IN ('pending','clean','infected','error')),
  av_engine TEXT NOT NULL,
  moderation_status TEXT NOT NULL DEFAULT 'pending' CHECK (moderation_status IN ('pending','approved','rejected')),
  moderated_by TEXT NULL REFERENCES staff_users(id),
  moderated_at INTEGER NULL,
  rejection_reason TEXT NULL,
  rights_declared_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER NULL
);
CREATE INDEX IF NOT EXISTS ix_documents_profile ON documents(profile_id) WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS suggestions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  candidate_profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  candidate_case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  score INTEGER NOT NULL CHECK (score BETWEEN 0 AND 100),
  score_breakdown TEXT NOT NULL,
  algorithm_version TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','sent','interested','passed','discarded','expired','withdrawn')),
  approved_by TEXT NULL REFERENCES staff_users(id),
  sent_at INTEGER NULL,
  responded_at INTEGER NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (profile_id, candidate_profile_id),
  CHECK (profile_id <> candidate_profile_id)
);
CREATE INDEX IF NOT EXISTS ix_suggestions_case ON suggestions(case_id, status, created_at);
CREATE INDEX IF NOT EXISTS ix_suggestions_candidate ON suggestions(candidate_profile_id);
CREATE INDEX IF NOT EXISTS ix_suggestions_proposed ON suggestions(created_at) WHERE status = 'proposed';

CREATE TABLE IF NOT EXISTS introductions (
  id TEXT PRIMARY KEY,
  suggestion_id TEXT NOT NULL UNIQUE REFERENCES suggestions(id) ON DELETE CASCADE,
  a_profile_id TEXT NOT NULL REFERENCES profiles(id),
  b_profile_id TEXT NOT NULL REFERENCES profiles(id),
  a_case_id TEXT NOT NULL REFERENCES cases(id),
  b_case_id TEXT NOT NULL REFERENCES cases(id),
  pair_key TEXT NOT NULL UNIQUE,
  state TEXT NOT NULL DEFAULT 'flagged' CHECK (state IN ('flagged','b_contacted','b_declined','consented','shared','meeting','closed')),
  a_consent_id TEXT NULL REFERENCES consent_records(id),
  b_consent_id TEXT NULL REFERENCES consent_records(id),
  details_shared_at INTEGER NULL,
  shared_by TEXT NULL REFERENCES staff_users(id),
  close_reason TEXT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  closed_at INTEGER NULL,
  CHECK (details_shared_at IS NULL OR (a_consent_id IS NOT NULL AND b_consent_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS ix_intro_a ON introductions(a_case_id, state);
CREATE INDEX IF NOT EXISTS ix_intro_b ON introductions(b_case_id, state);
CREATE INDEX IF NOT EXISTS ix_intro_open ON introductions(state, updated_at) WHERE state IN ('flagged','b_contacted','consented','shared','meeting');

CREATE TRIGGER IF NOT EXISTS trg_intro_require_both_consents
BEFORE UPDATE OF details_shared_at ON introductions
WHEN NEW.details_shared_at IS NOT NULL
BEGIN
  SELECT CASE
    WHEN NEW.a_consent_id IS NULL OR NEW.b_consent_id IS NULL
      OR NOT EXISTS (
        SELECT 1 FROM consent_records c
        WHERE c.id = NEW.a_consent_id
          AND c.profile_id = NEW.a_profile_id
          AND c.consent_type = 'share_details'
          AND c.scope_ref = NEW.id
          AND c.status = 'granted'
          AND c.given_by = 'subject'
      )
      OR NOT EXISTS (
        SELECT 1 FROM consent_records c
        WHERE c.id = NEW.b_consent_id
          AND c.profile_id = NEW.b_profile_id
          AND c.consent_type = 'share_details'
          AND c.scope_ref = NEW.id
          AND c.status = 'granted'
          AND c.given_by = 'subject'
      )
    THEN RAISE(ABORT, 'cannot share details without granted subject share_details consents for both parties')
  END;
END;

CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY,
  introduction_id TEXT NOT NULL REFERENCES introductions(id) ON DELETE CASCADE,
  scheduled_at INTEGER NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('office','other_venue','video','phone')),
  location_note_enc BLOB NULL,
  arranged_by TEXT NOT NULL REFERENCES staff_users(id),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','held','cancelled','no_show')),
  a_outcome TEXT NULL CHECK (a_outcome IS NULL OR a_outcome IN ('proceeding','not_proceeding','undecided')),
  b_outcome TEXT NULL CHECK (b_outcome IS NULL OR b_outcome IN ('proceeding','not_proceeding','undecided')),
  outcome_notes_enc BLOB NULL,
  follow_up_at INTEGER NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_meetings_upcoming ON meetings(scheduled_at) WHERE status = 'scheduled';
CREATE INDEX IF NOT EXISTS ix_meetings_intro ON meetings(introduction_id);

CREATE TABLE IF NOT EXISTS duplicate_flags (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  other_profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('phone','photo','name_dob')),
  distance INTEGER NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','dismissed','confirmed')),
  reviewed_by TEXT NULL REFERENCES staff_users(id),
  created_at INTEGER NOT NULL,
  UNIQUE (profile_id, other_profile_id, kind)
);

CREATE TABLE IF NOT EXISTS notification_templates (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  channel TEXT NOT NULL CHECK (channel IN ('sms','email','whatsapp','in_app')),
  dlt_template_id TEXT NULL,
  body TEXT NOT NULL,
  allowed_vars TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  account_id TEXT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  template_key TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('sms','email','whatsapp','in_app')),
  vars TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','delivered','failed','suppressed')),
  provider_message_id TEXT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL,
  error_code TEXT NULL,
  created_at INTEGER NOT NULL,
  sent_at INTEGER NULL,
  delivered_at INTEGER NULL,
  read_at INTEGER NULL
);
CREATE INDEX IF NOT EXISTS ix_notifications_inbox ON notifications(account_id, created_at DESC) WHERE channel = 'in_app';
CREATE INDEX IF NOT EXISTS ix_notifications_queue ON notifications(next_attempt_at) WHERE status IN ('queued','failed');

CREATE TABLE IF NOT EXISTS notification_preferences (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK (channel IN ('sms','email','whatsapp','in_app')),
  category TEXT NOT NULL CHECK (category IN ('service','marketing')),
  opted_out_at INTEGER NULL,
  PRIMARY KEY (account_id, channel, category)
);

CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  received_at INTEGER NOT NULL,
  processed_at INTEGER NULL,
  UNIQUE (provider, event_id)
);

CREATE TABLE IF NOT EXISTS profile_search_map (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  fts_rowid INTEGER NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS privacy_requests (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  profile_id TEXT NULL REFERENCES profiles(id),
  kind TEXT NOT NULL CHECK (kind IN ('export','correction','delete_profile','delete_account')),
  details_enc BLOB NULL,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','in_progress','completed','rejected')),
  legal_hold_reason TEXT NULL,
  requested_at INTEGER NOT NULL,
  completed_at INTEGER NULL,
  handled_by TEXT NULL REFERENCES staff_users(id)
);
CREATE INDEX IF NOT EXISTS ix_privacy_requests ON privacy_requests(status, requested_at);

CREATE TABLE IF NOT EXISTS data_exports (
  id TEXT PRIMARY KEY,
  privacy_request_id TEXT NOT NULL REFERENCES privacy_requests(id) ON DELETE CASCADE,
  file_key TEXT NOT NULL,
  wrapped_dek BLOB NOT NULL,
  expires_at INTEGER NOT NULL,
  downloaded_at INTEGER NULL
);

CREATE TABLE IF NOT EXISTS retention_runs (
  id TEXT PRIMARY KEY,
  job_key TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('preview','execute')),
  preview_run_id TEXT NULL,
  started_by TEXT NULL REFERENCES staff_users(id),
  started_at INTEGER NOT NULL,
  finished_at INTEGER NULL,
  candidate_count INTEGER NOT NULL DEFAULT 0,
  affected_count INTEGER NOT NULL DEFAULT 0,
  report TEXT NOT NULL
);

-- Hot-path matching & queue indexes (DATABASE_SCHEMA.md §5)
CREATE INDEX IF NOT EXISTS ix_profiles_match ON profiles(gender, religion_id, marital_status, birth_ym) WHERE is_matchable = 1;
CREATE INDEX IF NOT EXISTS ix_profiles_match_caste ON profiles(gender, caste_id, birth_ym) WHERE is_matchable = 1;
CREATE INDEX IF NOT EXISTS ix_profiles_match_denom ON profiles(gender, denomination_id, birth_ym) WHERE is_matchable = 1;
CREATE INDEX IF NOT EXISTS ix_profiles_match_city ON profiles(gender, city_id, birth_ym) WHERE is_matchable = 1;
CREATE INDEX IF NOT EXISTS ix_cases_callbacks ON cases(next_callback_at, id) WHERE state IN ('DeskCallPending','Called') AND next_callback_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_cases_desk_assigned ON cases(assigned_desk_id, state, next_callback_at);
CREATE INDEX IF NOT EXISTS ix_cases_mm_assigned ON cases(assigned_matchmaker_id, state, updated_at);
CREATE INDEX IF NOT EXISTS ix_cases_state_updated ON cases(state, updated_at);
CREATE INDEX IF NOT EXISTS ix_cases_sla ON cases(sla_due_at) WHERE state <> 'Closed' AND sla_due_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_cases_expiry ON cases(membership_expires_at) WHERE state <> 'Closed' AND membership_expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_case_transitions_case ON case_transitions(case_id, created_at);
CREATE INDEX IF NOT EXISTS ix_call_logs_staff ON call_logs(staff_user_id, started_at);
CREATE INDEX IF NOT EXISTS ix_ledger_status_date ON payment_ledger_entries(status, received_on);
