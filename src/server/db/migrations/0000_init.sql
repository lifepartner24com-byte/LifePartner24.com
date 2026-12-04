-- Lifepartner24 Phase 2 Foundation Schema (SQLite 3.54+ / SQLCipher)

CREATE TABLE IF NOT EXISTS _migrations (
  id TEXT PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  phone_hash BLOB NOT NULL UNIQUE,
  phone_enc BLOB NOT NULL,
  phone_last4 TEXT NOT NULL,
  email_hash BLOB NULL,
  email_enc BLOB NULL,
  email_verified_at INTEGER NULL,
  preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en','te','hi')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','deleted')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER NULL,
  deleted_at INTEGER NULL
);

CREATE TABLE IF NOT EXISTS member_sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash BLOB NOT NULL UNIQUE,
  csrf_secret BLOB NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  idle_expires_at INTEGER NOT NULL,
  absolute_expires_at INTEGER NOT NULL,
  ua_summary TEXT NOT NULL,
  ip_hash BLOB NOT NULL,
  revoked_at INTEGER NULL,
  revoked_reason TEXT NULL
);
CREATE INDEX IF NOT EXISTS ix_member_sessions_account ON member_sessions(account_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS otp_challenges (
  id TEXT PRIMARY KEY,
  phone_hash BLOB NOT NULL,
  code_hash BLOB NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER NULL,
  created_at INTEGER NOT NULL,
  ip_hash BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_otp_phone_created ON otp_challenges(phone_hash, created_at);
CREATE INDEX IF NOT EXISTS ix_otp_expires ON otp_challenges(expires_at);

CREATE TABLE IF NOT EXISTS rate_limit_counters (
  bucket_key TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  count INTEGER NOT NULL CHECK (count >= 0),
  PRIMARY KEY (bucket_key, window_start)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  email_enc BLOB NULL,
  password_hash TEXT NOT NULL,
  mfa_secret_enc BLOB NULL,
  mfa_enrolled_at INTEGER NULL,
  mfa_last_step INTEGER NULL,
  status TEXT NOT NULL DEFAULT 'pending_setup' CHECK (status IN ('pending_setup','active','disabled')),
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NULL,
  work_location TEXT NOT NULL DEFAULT 'office' CHECK (work_location IN ('office','home','both')),
  created_by TEXT NULL REFERENCES staff_users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  last_login_at INTEGER NULL,
  CHECK (status <> 'active' OR mfa_enrolled_at IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE CHECK (key IN ('registration_desk','matchmaker','accounts','admin')),
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_user_roles (
  staff_user_id TEXT NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  granted_by TEXT NULL REFERENCES staff_users(id),
  granted_at INTEGER NOT NULL,
  PRIMARY KEY (staff_user_id, role_id)
);

CREATE TABLE IF NOT EXISTS staff_sessions (
  id TEXT PRIMARY KEY,
  staff_user_id TEXT NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  token_hash BLOB NOT NULL UNIQUE,
  csrf_secret BLOB NOT NULL,
  stage TEXT NOT NULL DEFAULT 'pre_mfa' CHECK (stage IN ('pre_mfa','full')),
  mfa_verified_at INTEGER NULL,
  access_jwt_sub TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  idle_expires_at INTEGER NOT NULL,
  absolute_expires_at INTEGER NOT NULL,
  ua_summary TEXT NOT NULL,
  ip_hash BLOB NOT NULL,
  revoked_at INTEGER NULL,
  revoked_reason TEXT NULL
);

CREATE TABLE IF NOT EXISTS staff_recovery_codes (
  id TEXT PRIMARY KEY,
  staff_user_id TEXT NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at INTEGER NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_setup_tokens (
  id TEXT PRIMARY KEY,
  token_hash BLOB NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL CHECK (relationship IN ('self','son','daughter','brother','sister','friend','relative')),
  subject_name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('male','female')),
  dob_enc BLOB NOT NULL,
  birth_ym INTEGER NOT NULL,
  marital_status TEXT NOT NULL CHECK (marital_status IN ('never_married','divorced','widowed','awaiting_divorce','annulled')),
  religion_id TEXT NOT NULL,
  caste_id TEXT NULL,
  denomination_id TEXT NULL,
  city_id TEXT NULL,
  state_id TEXT NOT NULL,
  subject_cannot_consent INTEGER NOT NULL DEFAULT 0 CHECK (subject_cannot_consent IN (0,1)),
  dup_key_hash BLOB NOT NULL,
  is_matchable INTEGER NOT NULL DEFAULT 0 CHECK (is_matchable IN (0,1)),
  activated_at INTEGER NULL,
  paused_at INTEGER NULL,
  current_case_id TEXT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER NULL
);
CREATE INDEX IF NOT EXISTS ix_profiles_account ON profiles(account_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS ix_profiles_dupkey ON profiles(dup_key_hash);

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  ref_code TEXT NOT NULL UNIQUE,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN (
    'Submitted','DeskCallPending','Called','ConsentVerified',
    'PaymentPending','PaymentConfirmed','Approved','Stage2Open',
    'Stage2Received','UnderReview','Active','MatchSuggested',
    'MemberInterested','CounterpartyFlagged','BothConsented',
    'MeetingScheduled','Closed'
  )),
  closed_outcome TEXT NULL CHECK (closed_outcome IN ('Matched','Withdrawn','Expired','Rejected')),
  closed_reason_code TEXT NULL,
  closed_at INTEGER NULL,
  assigned_desk_id TEXT NULL REFERENCES staff_users(id),
  assigned_matchmaker_id TEXT NULL REFERENCES staff_users(id),
  plan_id TEXT NULL,
  call_attempts INTEGER NOT NULL DEFAULT 0,
  next_callback_at INTEGER NULL,
  sla_due_at INTEGER NULL,
  lawyer_review_required INTEGER NOT NULL DEFAULT 0 CHECK (lawyer_review_required IN (0,1)),
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  CHECK ((state = 'Closed') = (closed_outcome IS NOT NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_cases_open_profile ON cases(profile_id) WHERE state <> 'Closed';
CREATE INDEX IF NOT EXISTS ix_cases_account ON cases(account_id, created_at);
CREATE INDEX IF NOT EXISTS ix_cases_queue_new ON cases(created_at, id) WHERE state IN ('Submitted','DeskCallPending') AND assigned_desk_id IS NULL;

CREATE TABLE IF NOT EXISTS case_transitions (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  transition_id TEXT NOT NULL,
  from_state TEXT NULL,
  to_state TEXT NOT NULL,
  closed_outcome TEXT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('member','staff','system')),
  actor_id TEXT NULL,
  reason_code TEXT NULL,
  notes_enc BLOB NULL,
  request_id TEXT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS call_logs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  introduction_id TEXT NULL,
  staff_user_id TEXT NOT NULL REFERENCES staff_users(id),
  direction TEXT NOT NULL CHECK (direction IN ('outbound','inbound')),
  attempt_no INTEGER NOT NULL,
  called_party TEXT NOT NULL CHECK (called_party IN ('submitter','subject','counterparty')),
  called_different_number INTEGER NOT NULL DEFAULT 0 CHECK (called_different_number IN (0,1)),
  outcome TEXT NOT NULL CHECK (outcome IN ('reached','no_answer','busy','switched_off','wrong_number','declined','callback_requested')),
  recording_notice_given INTEGER NOT NULL CHECK (recording_notice_given IN (0,1)),
  recording_consent TEXT NOT NULL CHECK (recording_consent IN ('yes','no','not_recorded')),
  notes_enc BLOB NULL,
  started_at INTEGER NOT NULL,
  duration_s INTEGER NULL,
  next_callback_at INTEGER NULL
);
CREATE INDEX IF NOT EXISTS ix_call_logs_case ON call_logs(case_id, started_at DESC);

CREATE TABLE IF NOT EXISTS consent_records (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  case_id TEXT NULL REFERENCES cases(id),
  consent_type TEXT NOT NULL CHECK (consent_type IN ('listing','cat_religion','cat_caste','cat_horoscope','cat_photos','cat_income','cat_family','share_details','call_recording','marketing')),
  scope_ref TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('granted','withdrawn')),
  given_by TEXT NOT NULL CHECK (given_by IN ('subject','submitter')),
  method TEXT NOT NULL CHECK (method IN ('phone_call','in_app','written','in_person')),
  call_log_id TEXT NULL REFERENCES call_logs(id),
  called_different_number INTEGER NULL CHECK (called_different_number IN (0,1)),
  recorded_by_staff_id TEXT NULL REFERENCES staff_users(id),
  recorded_via_account_id TEXT NULL REFERENCES accounts(id),
  notice_version TEXT NOT NULL,
  purpose_code TEXT NOT NULL,
  evidence_note_enc BLOB NULL,
  created_at INTEGER NOT NULL,
  CHECK (consent_type NOT IN ('listing','share_details') OR (given_by = 'subject' AND method <> 'in_app') OR status = 'withdrawn'),
  CHECK (method <> 'phone_call' OR call_log_id IS NOT NULL),
  CHECK (method <> 'phone_call' OR consent_type NOT IN ('listing','share_details') OR status <> 'granted' OR called_different_number IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS ix_consents_lookup ON consent_records(profile_id, consent_type, scope_ref, created_at DESC);

CREATE TABLE IF NOT EXISTS plans (
  id TEXT PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  gst_rate_bp INTEGER NOT NULL DEFAULT 1800,
  validity_days INTEGER NOT NULL CHECK (validity_days > 0),
  inclusions TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0,1)),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NULL REFERENCES staff_users(id),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_ledger_entries (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id),
  plan_id TEXT NOT NULL REFERENCES plans(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  mode TEXT NOT NULL CHECK (mode IN ('upi','bank_transfer','cash')),
  transaction_ref TEXT NULL,
  received_on TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','verified','voided')),
  recorded_by TEXT NOT NULL REFERENCES staff_users(id),
  recorded_at INTEGER NOT NULL,
  verified_by TEXT NULL REFERENCES staff_users(id),
  verified_at INTEGER NULL,
  receipt_no TEXT NULL UNIQUE,
  notes TEXT NULL,
  void_reason TEXT NULL,
  voided_by TEXT NULL REFERENCES staff_users(id),
  voided_at INTEGER NULL,
  void_verified_by TEXT NULL REFERENCES staff_users(id),
  void_verified_at INTEGER NULL,
  amount_override_reason TEXT NULL,
  CHECK (mode = 'cash' OR transaction_ref IS NOT NULL),
  CHECK (transaction_ref IS NULL OR (transaction_ref NOT GLOB '*[^A-Za-z0-9]*' AND length(transaction_ref) BETWEEN 6 AND 30)),
  CHECK (verified_by IS NULL OR verified_by <> recorded_by),
  CHECK (status = 'voided' OR ((status = 'verified') = (verified_by IS NOT NULL))),
  CHECK (notes IS NULL OR (replace(replace(replace(notes,' ',''),'-',''),'.','') NOT GLOB '*@*' AND replace(replace(replace(notes,' ',''),'-',''),'.','') NOT GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*')),
  CHECK (void_reason IS NULL OR (replace(replace(replace(void_reason,' ',''),'-',''),'.','') NOT GLOB '*@*' AND replace(replace(replace(void_reason,' ',''),'-',''),'.','') NOT GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*')),
  CHECK (amount_override_reason IS NULL OR (replace(replace(replace(amount_override_reason,' ',''),'-',''),'.','') NOT GLOB '*@*' AND replace(replace(replace(amount_override_reason,' ',''),'-',''),'.','') NOT GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*')),
  CHECK (status <> 'voided' OR (void_reason IS NOT NULL AND length(trim(void_reason)) > 0 AND voided_by IS NOT NULL)),
  CHECK (status <> 'voided' OR void_verified_by IS NULL OR void_verified_by <> voided_by)
);
CREATE UNIQUE INDEX IF NOT EXISTS ux_ledger_ref ON payment_ledger_entries(mode, transaction_ref) WHERE transaction_ref IS NOT NULL AND status <> 'voided';
CREATE INDEX IF NOT EXISTS ix_ledger_case ON payment_ledger_entries(case_id, status);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  ledger_entry_id TEXT NOT NULL UNIQUE REFERENCES payment_ledger_entries(id),
  invoice_no TEXT NOT NULL UNIQUE,
  fy TEXT NOT NULL,
  issued_at INTEGER NOT NULL,
  buyer_name TEXT NOT NULL,
  taxable_paise INTEGER NOT NULL,
  cgst_paise INTEGER NOT NULL,
  sgst_paise INTEGER NOT NULL,
  igst_paise INTEGER NOT NULL,
  total_paise INTEGER NOT NULL,
  pdf_file_key TEXT NULL
);

CREATE TABLE IF NOT EXISTS refunds (
  id TEXT PRIMARY KEY,
  ledger_entry_id TEXT NOT NULL REFERENCES payment_ledger_entries(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  mode TEXT NOT NULL CHECK (mode IN ('upi','bank_transfer','cash')),
  transaction_ref TEXT NULL,
  reason TEXT NOT NULL,
  refunded_on TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','verified','voided')),
  recorded_by TEXT NOT NULL REFERENCES staff_users(id),
  recorded_at INTEGER NOT NULL,
  verified_by TEXT NULL REFERENCES staff_users(id),
  verified_at INTEGER NULL,
  void_reason TEXT NULL,
  voided_by TEXT NULL REFERENCES staff_users(id),
  voided_at INTEGER NULL,
  void_verified_by TEXT NULL REFERENCES staff_users(id),
  void_verified_at INTEGER NULL,
  credit_note_no TEXT NULL UNIQUE,
  CHECK (verified_by IS NULL OR verified_by <> recorded_by),
  CHECK (replace(replace(replace(reason,' ',''),'-',''),'.','') NOT GLOB '*@*' AND replace(replace(replace(reason,' ',''),'-',''),'.','') NOT GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*'),
  CHECK (void_reason IS NULL OR (replace(replace(replace(void_reason,' ',''),'-',''),'.','') NOT GLOB '*@*' AND replace(replace(replace(void_reason,' ',''),'-',''),'.','') NOT GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*')),
  CHECK (status <> 'voided' OR (void_reason IS NOT NULL AND length(trim(void_reason)) > 0 AND voided_by IS NOT NULL)),
  CHECK (status <> 'voided' OR void_verified_by IS NULL OR void_verified_by <> voided_by)
);

CREATE TABLE IF NOT EXISTS risk_flags (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('many_profiles','detail_mismatch','wrong_number','abuse','sms_abuse','same_number_consent')),
  detail TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','dismissed','confirmed')),
  created_at INTEGER NOT NULL,
  reviewed_by TEXT NULL REFERENCES staff_users(id)
);

CREATE TABLE IF NOT EXISTS staff_alerts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('overdue_callback','sla_breach','member_interest','after_hours_access','refund_due','integrity_failure','sms_budget','backup_failure','desk_lead_review')),
  target_role TEXT NOT NULL,
  case_id TEXT NULL REFERENCES cases(id),
  staff_user_id TEXT NULL REFERENCES staff_users(id),
  created_at INTEGER NOT NULL,
  acknowledged_by TEXT NULL REFERENCES staff_users(id),
  acknowledged_at INTEGER NULL
);
CREATE INDEX IF NOT EXISTS ix_staff_alerts_open ON staff_alerts(target_role, created_at) WHERE acknowledged_at IS NULL;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT NULL REFERENCES staff_users(id),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cache_versions (
  tag TEXT PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('member','staff','system','anonymous')),
  actor_id TEXT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  case_id TEXT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('success','denied','failure')),
  ip_hash BLOB NULL,
  request_id TEXT NOT NULL,
  after_hours INTEGER NOT NULL DEFAULT 0 CHECK (after_hours IN (0,1)),
  metadata TEXT NOT NULL,
  prev_hash BLOB NOT NULL,
  hash BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_audit_entity ON audit_log(entity_type, entity_id, at);
CREATE INDEX IF NOT EXISTS ix_audit_actor ON audit_log(actor_id, at);
CREATE INDEX IF NOT EXISTS ix_audit_action ON audit_log(action, at);

-- Contentless FTS5 index for staff search
CREATE VIRTUAL TABLE IF NOT EXISTS profile_search_fts USING fts5(
  subject_name,
  ref_code,
  content='',
  contentless_delete=1,
  tokenize='unicode61 remove_diacritics 2'
);

-- Append-only triggers
CREATE TRIGGER IF NOT EXISTS trg_case_transitions_no_update BEFORE UPDATE ON case_transitions BEGIN SELECT RAISE(ABORT, 'case_transitions is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_case_transitions_no_delete BEFORE DELETE ON case_transitions BEGIN SELECT RAISE(ABORT, 'case_transitions is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_consent_records_no_update BEFORE UPDATE ON consent_records BEGIN SELECT RAISE(ABORT, 'consent_records is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_consent_records_no_delete BEFORE DELETE ON consent_records BEGIN SELECT RAISE(ABORT, 'consent_records is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_call_logs_no_update BEFORE UPDATE ON call_logs BEGIN SELECT RAISE(ABORT, 'call_logs is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_call_logs_no_delete BEFORE DELETE ON call_logs BEGIN SELECT RAISE(ABORT, 'call_logs is append-only'); END;

CREATE TRIGGER IF NOT EXISTS trg_audit_log_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS trg_audit_log_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

-- Financial immutability & no-delete triggers
CREATE TRIGGER IF NOT EXISTS trg_ledger_no_delete BEFORE DELETE ON payment_ledger_entries BEGIN SELECT RAISE(ABORT, 'payment_ledger_entries cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS trg_invoices_no_delete BEFORE DELETE ON invoices BEGIN SELECT RAISE(ABORT, 'invoices cannot be deleted'); END;
CREATE TRIGGER IF NOT EXISTS trg_refunds_no_delete BEFORE DELETE ON refunds BEGIN SELECT RAISE(ABORT, 'refunds cannot be deleted'); END;

CREATE TRIGGER IF NOT EXISTS trg_ledger_verified_immutable
BEFORE UPDATE ON payment_ledger_entries
WHEN OLD.status = 'verified'
BEGIN
  SELECT CASE
    WHEN NEW.amount_paise <> OLD.amount_paise
      OR NEW.transaction_ref IS NOT OLD.transaction_ref
      OR NEW.received_on <> OLD.received_on
      OR NEW.recorded_by <> OLD.recorded_by
      OR NEW.verified_by IS NOT OLD.verified_by
      OR NEW.verified_at IS NOT OLD.verified_at
    THEN RAISE(ABORT, 'verified ledger entry core fields are immutable')
    WHEN NEW.status NOT IN ('verified', 'voided')
    THEN RAISE(ABORT, 'verified ledger entry can only transition to voided')
    WHEN NEW.status = 'voided' AND (
      NEW.void_reason IS NULL OR length(trim(NEW.void_reason)) = 0
      OR NEW.voided_by IS NULL
      OR NEW.void_verified_by IS NULL
      OR NEW.void_verified_by = NEW.voided_by
    )
    THEN RAISE(ABORT, 'voiding a verified ledger entry requires void_reason and second-person void_verified_by')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_refunds_verified_immutable
BEFORE UPDATE ON refunds
WHEN OLD.status = 'verified'
BEGIN
  SELECT CASE
    WHEN NEW.amount_paise <> OLD.amount_paise
      OR NEW.transaction_ref IS NOT OLD.transaction_ref
      OR NEW.refunded_on <> OLD.refunded_on
      OR NEW.recorded_by <> OLD.recorded_by
      OR NEW.verified_by IS NOT OLD.verified_by
      OR NEW.verified_at IS NOT OLD.verified_at
    THEN RAISE(ABORT, 'verified refund core fields are immutable')
    WHEN NEW.status NOT IN ('verified', 'voided')
    THEN RAISE(ABORT, 'verified refund can only transition to voided')
    WHEN NEW.status = 'voided' AND (
      NEW.void_reason IS NULL OR length(trim(NEW.void_reason)) = 0
      OR NEW.voided_by IS NULL
      OR NEW.void_verified_by IS NULL
      OR NEW.void_verified_by = NEW.voided_by
    )
    THEN RAISE(ABORT, 'voiding a verified refund requires void_reason and second-person void_verified_by')
  END;
END;
