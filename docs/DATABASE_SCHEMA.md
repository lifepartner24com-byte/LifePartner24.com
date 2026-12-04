# Lifepartner24: Database Schema and Index Plan

| Field | Value |
|---|---|
| Status | Phase 1 design, waiting for operator approval. No migrations exist yet. |
| Engine | SQLite 3 (WAL) + SQLCipher via better-sqlite3-multiple-ciphers, Drizzle ORM |
| Last updated | 2026-12-03 |

---

## 1. Conventions

- Table names are plural snake_case. `cases` avoids the SQL keyword `CASE`.
- **Primary keys**: `id TEXT` holding 128-bit random base32 IDs (26 chars). No AUTOINCREMENT IDs are ever exposed.
- **Timestamps**: `INTEGER` Unix epoch milliseconds (UTC). Dates without time (`received_on`) are `TEXT` `YYYY-MM-DD`.
- **Money**: `INTEGER` paise. No floats.
- **Encrypted columns** end in `_enc`: `BLOB` = `keyId(1B) ‖ nonce(12B) ‖ ciphertext ‖ tag(16B)`, AES-256-GCM, with the AAD bound to `table.column.rowId` so ciphertexts cannot be moved between rows.
- **Keyed hashes** end in `_hash`: `BLOB` HMAC-SHA256 with `HMAC_PEPPER`.
- **Enums**: `TEXT` with `CHECK (col IN (...))`, mirrored by Zod enums.
- **Append-only tables** (`case_transitions`, `consent_records`, `audit_log`, `call_logs`): `BEFORE UPDATE` / `BEFORE DELETE` triggers `RAISE(ABORT)`. Corrections are new rows. Retention purges of these tables run only through the offline maintenance script, which temporarily uses a separate migration-level role (documented in DEPLOYMENT_AND_BACKUP.md).
- **Financial immutability**: `BEFORE DELETE` triggers (`RAISE(ABORT)`) protect `payment_ledger_entries`, `refunds`, and `invoices`. Once verified, `BEFORE UPDATE` triggers prevent changes to `amount_paise`, `transaction_ref`, `received_on`, and `recorded_by`.
- Every foreign key is declared, with `PRAGMA foreign_keys=ON`.

### Entity → table mapping

| Entity (brief) | Table(s) |
|---|---|
| Account | `accounts`, `member_sessions`, `otp_challenges` |
| Profile | `profiles`, `profile_biodata`, `partner_preferences`, `profile_visibility`, `intake_drafts` |
| Case | `cases`, `case_transitions`, `callback_requests` |
| CallLog | `call_logs` |
| ConsentRecord | `consent_records` |
| PaymentLedger | `plans`, `payment_ledger_entries`, `invoices`, `refunds`, `doc_sequences` |
| Document/Photo | `photos`, `photo_hash_bands`, `documents` |
| Suggestion | `suggestions` |
| Introduction | `introductions` |
| Meeting | `meetings` |
| EventEnquiry | `event_enquiries` (+ `contact_messages`) |
| StaffUser | `staff_users`, `staff_sessions`, `staff_recovery_codes` |
| Role | `roles`, `staff_user_roles` (the permission matrix itself is code, see TRD §5) |
| AuditLog | `audit_log` |
| Notification | `notification_templates`, `notifications`, `notification_preferences`, `staff_alerts`, `webhook_events` |
| Supporting | `lookup_items`, `settings`, `content_pages`, `faq_items`, `success_stories`, `duplicate_flags`, `risk_flags`, `privacy_requests`, `data_exports`, `retention_runs`, `rate_limit_counters`, `cache_versions`, `profile_search_fts` |

---

## 2. ERD (core)

```mermaid
erDiagram
  accounts ||--o{ member_sessions : has
  accounts ||--o{ profiles : submits
  accounts ||--o{ intake_drafts : autosaves
  accounts ||--o{ notifications : receives
  profiles ||--|| profile_biodata : details
  profiles ||--|| partner_preferences : prefers
  profiles ||--o{ profile_visibility : controls
  profiles ||--o{ cases : "has (one open)"
  profiles ||--o{ photos : has
  profiles ||--o{ documents : has
  profiles ||--o{ consent_records : "consents of subject"
  cases ||--o{ case_transitions : history
  cases ||--o{ call_logs : calls
  cases ||--o{ callback_requests : requests
  cases ||--o{ payment_ledger_entries : payments
  payment_ledger_entries ||--o| invoices : invoiced
  payment_ledger_entries ||--o{ refunds : refunded
  plans ||--o{ payment_ledger_entries : priced
  cases ||--o{ suggestions : "suggested to"
  suggestions ||--o| introductions : "becomes"
  introductions ||--o{ meetings : arranges
  introductions ||--o{ consent_records : "share consents"
  staff_users ||--o{ staff_user_roles : has
  roles ||--o{ staff_user_roles : grants
  staff_users ||--o{ staff_sessions : has
  staff_users ||--o{ call_logs : makes
  staff_users ||--o{ payment_ledger_entries : "records/verifies"

  accounts {
    text id PK
    blob phone_hash UK
    blob phone_enc
    text status
  }
  profiles {
    text id PK
    text account_id FK
    text relationship
    text gender
    blob dob_enc
    int birth_ym
    int is_matchable
  }
  cases {
    text id PK
    text ref_code UK
    text profile_id FK
    text state
    text closed_outcome
    int next_callback_at
    int version
  }
  consent_records {
    text id PK
    text profile_id FK
    text consent_type
    text status
    text given_by
    text call_log_id FK
  }
  payment_ledger_entries {
    text id PK
    text case_id FK
    int amount_paise
    text recorded_by FK
    text verified_by FK
    text status
  }
  suggestions {
    text id PK
    text profile_id FK
    text candidate_profile_id FK
    int score
    text status
  }
  introductions {
    text id PK
    text pair_key UK
    text state
    int details_shared_at
  }
```

---

## 3. Tables

Columns are listed as `name type [constraints] - note`. Columns marked 🔒 are field-level encrypted.

### 3.1 Identity and sessions

**accounts**
- `id TEXT PK`
- `phone_hash BLOB NOT NULL UNIQUE`: HMAC of E.164 number
- `phone_enc BLOB NOT NULL` 🔒
- `phone_last4 TEXT NOT NULL`: for masked display ("•••• 6431")
- `email_hash BLOB NULL`, `email_enc BLOB NULL` 🔒, `email_verified_at INTEGER NULL`
- `preferred_language TEXT NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en','te','hi'))`
- `status TEXT NOT NULL CHECK (status IN ('active','suspended','deleted'))`
- `created_at`, `updated_at`, `last_login_at`, `deleted_at INTEGER NULL`

**member_sessions**
- `id TEXT PK`, `account_id TEXT NOT NULL FK→accounts ON DELETE CASCADE`
- `token_hash BLOB NOT NULL UNIQUE`: SHA-256 of the opaque token
- `csrf_secret BLOB NOT NULL`
- `created_at`, `last_seen_at`, `idle_expires_at`, `absolute_expires_at INTEGER NOT NULL`
- `ua_summary TEXT`: e.g. "Chrome on Android"; never the full UA string
- `ip_hash BLOB`, `revoked_at INTEGER NULL`, `revoked_reason TEXT NULL`

**otp_challenges**
- `id TEXT PK`, `phone_hash BLOB NOT NULL`, `code_hash BLOB NOT NULL`
- `attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts <= 5)`
- `expires_at INTEGER NOT NULL`, `consumed_at INTEGER NULL`, `created_at INTEGER NOT NULL`, `ip_hash BLOB`

**rate_limit_counters**
- `bucket_key TEXT NOT NULL` (e.g. `otp:phone:<hash>`), `window_start INTEGER NOT NULL`, `count INTEGER NOT NULL`
- `PRIMARY KEY (bucket_key, window_start)`; WITHOUT ROWID

**staff_users**
- `id TEXT PK`, `username TEXT NOT NULL UNIQUE COLLATE NOCASE`, `display_name TEXT NOT NULL`
- `email_enc BLOB NULL` 🔒
- `password_hash TEXT NOT NULL`: Argon2id PHC string
- `mfa_secret_enc BLOB NULL` 🔒, `mfa_enrolled_at INTEGER NULL`, `mfa_last_step INTEGER NULL`: TOTP replay guard
- `status TEXT CHECK (status IN ('pending_setup','active','disabled'))`
- `failed_logins INTEGER NOT NULL DEFAULT 0`, `locked_until INTEGER NULL`
- `work_location TEXT CHECK (work_location IN ('office','home','both'))`: OI-03
- `created_by TEXT NULL FK→staff_users`, `created_at`, `updated_at`, `last_login_at`
- `CHECK (status <> 'active' OR mfa_enrolled_at IS NOT NULL)`: no active staff without MFA

**roles**: `id TEXT PK`, `key TEXT UNIQUE CHECK (key IN ('registration_desk','matchmaker','accounts','admin'))`, `name TEXT`

**staff_user_roles**: `staff_user_id FK`, `role_id FK`, `granted_by FK→staff_users`, `granted_at`; `PRIMARY KEY (staff_user_id, role_id)`

**staff_sessions**: like `member_sessions` plus `mfa_verified_at INTEGER NULL`, `access_jwt_sub TEXT` (Cloudflare Access identity), `stage TEXT CHECK (stage IN ('pre_mfa','full'))`

**staff_recovery_codes**: `id`, `staff_user_id FK`, `code_hash TEXT` (Argon2id), `used_at NULL`

### 3.2 Profiles

**profiles** (Stage 1 core plus denormalised matching columns)
- `id TEXT PK`, `account_id TEXT NOT NULL FK→accounts`
- `relationship TEXT NOT NULL CHECK (relationship IN ('self','son','daughter','brother','sister','friend','relative'))`
- `subject_name TEXT NOT NULL`: display/search name. Not field-encrypted, so FTS works; the whole DB is encrypted at rest (ADR).
- `gender TEXT NOT NULL CHECK (gender IN ('male','female'))`: A2/OI-32
- `dob_enc BLOB NOT NULL` 🔒, `birth_ym INTEGER NOT NULL`: YYYYMM, for indexing
- `marital_status TEXT NOT NULL CHECK (marital_status IN ('never_married','divorced','widowed','awaiting_divorce','annulled'))`: OI-46 confirm list
- `religion_id TEXT NOT NULL FK→lookup_items`
- `caste_id TEXT NULL FK→lookup_items`, `sub_caste_id TEXT NULL FK`, `denomination_id TEXT NULL FK`, `community_other TEXT NULL`
- `city_id TEXT NULL FK`, `state_id TEXT NOT NULL FK`
- `education_level_id TEXT NULL FK`, `education_summary TEXT`, `occupation_id TEXT NULL FK`, `occupation_summary TEXT`
- `mother_tongue_id TEXT NULL FK`, `height_cm INTEGER NULL CHECK (height_cm BETWEEN 120 AND 230)`
- `diet TEXT NULL CHECK (diet IN ('veg','non_veg','eggetarian','vegan','jain'))`, `smoking TEXT NULL`, `drinking TEXT NULL`
- `preferred_call_window TEXT`, `call_language TEXT`
- `subject_cannot_consent INTEGER NOT NULL DEFAULT 0`: sets `lawyer_review_required` on the case
- `dup_key_hash BLOB NOT NULL`: HMAC(normalised name ‖ DOB)
- `is_matchable INTEGER NOT NULL DEFAULT 0 CHECK (is_matchable IN (0,1))`: maintained only by the state machine
- `activated_at INTEGER NULL`, `paused_at INTEGER NULL`
- `current_case_id TEXT NULL FK→cases`
- `created_at`, `updated_at`, `deleted_at INTEGER NULL`
- Hindu/Christian conditional requirements (caste vs denomination) are enforced in Zod and the DAL, because they depend on lookup data.

**profile_biodata** (Stage 2; one row per profile)
- `profile_id TEXT PK FK→profiles ON DELETE CASCADE`
- Personal: `full_name TEXT`, `weight_kg INTEGER NULL`, `complexion TEXT NULL`, `body_type TEXT NULL`, `disability_note_enc BLOB NULL` 🔒, `languages_known TEXT` (JSON array of lookup ids), `children_count INTEGER NULL`, `hobbies TEXT NULL`
- Horoscope 🔒: `birth_time_place_enc BLOB NULL`, `gotra_enc BLOB NULL`, `nakshatra_enc BLOB NULL`, `rashi_enc BLOB NULL`, `dosham_enc BLOB NULL`
- Christian: `church_diocese TEXT NULL`
- Career: `highest_qualification_id FK NULL`, `institution TEXT NULL`, `additional_qualifications TEXT NULL`, `designation TEXT NULL`, `employer TEXT NULL`, `employment_type TEXT NULL`, `work_city_id FK NULL`, `annual_income_enc BLOB NULL` 🔒
- Family 🔒: `family_enc BLOB NULL` (encrypted JSON validated by Zod: parents' names and occupations, siblings, family type, values, native place, residence, property note, family contact name). `family_contact_phone_enc BLOB NULL` 🔒
- Contact 🔒: `alternate_phone_enc BLOB NULL`, `address_enc BLOB NULL`
- `submitted_at INTEGER NULL`, `reviewed_at INTEGER NULL`, `reviewed_by FK NULL`, `pending_changes_enc BLOB NULL` 🔒 (diff waiting for review, FR-051)
- `updated_at`

**partner_preferences**
- `profile_id TEXT PK FK`
- `age_min INTEGER NOT NULL`, `age_max INTEGER NOT NULL`, `CHECK (age_min >= 18 AND age_max <= 80 AND age_min <= age_max)`
- `height_min_cm INTEGER NULL`, `height_max_cm INTEGER NULL`
- `marital_statuses TEXT NOT NULL`, `religion_ids TEXT`, `caste_ids TEXT`, `denomination_ids TEXT`, `education_min_rank INTEGER NULL`, `occupation_ids TEXT`, `state_ids TEXT`, `city_ids TEXT`, `diets TEXT`: JSON arrays (validated by Zod)
- `strict_flags TEXT NOT NULL`: JSON object `{religion:true, marital_status:true, caste:false, ...}`
- `other_expectations TEXT NULL`
- `updated_at`

**profile_visibility**: `profile_id FK`, `field_group TEXT CHECK (field_group IN ('religion','caste','horoscope','income','family','photos','contact'))`, `level TEXT NOT NULL DEFAULT 'staff_only' CHECK (level IN ('staff_only','share_on_mutual_consent'))`, `updated_at`; `PRIMARY KEY (profile_id, field_group)`

**intake_drafts**: `id PK`, `account_id FK`, `profile_id FK NULL`, `step INTEGER`, `data_enc BLOB` 🔒, `updated_at`, `expires_at`

### 3.3 Cases

**cases**
- `id TEXT PK`, `ref_code TEXT NOT NULL UNIQUE`
- `profile_id TEXT NOT NULL FK→profiles`, `account_id TEXT NOT NULL FK→accounts`: denormalised for single-predicate owner scoping
- `state TEXT NOT NULL CHECK (state IN ('Submitted','DeskCallPending','Called','ConsentVerified','PaymentPending','PaymentConfirmed','Approved','Stage2Open','Stage2Received','UnderReview','Active','MatchSuggested','MemberInterested','CounterpartyFlagged','BothConsented','MeetingScheduled','Closed'))`
- `closed_outcome TEXT NULL CHECK (closed_outcome IN ('Matched','Withdrawn','Expired','Rejected'))`
- `CHECK ((state = 'Closed') = (closed_outcome IS NOT NULL))`
- `closed_reason_code TEXT NULL`, `closed_at INTEGER NULL`
- `assigned_desk_id TEXT NULL FK→staff_users`, `assigned_matchmaker_id TEXT NULL FK→staff_users`
- `plan_id TEXT NULL FK→plans`
- `call_attempts INTEGER NOT NULL DEFAULT 0`, `next_callback_at INTEGER NULL`, `sla_due_at INTEGER NULL`
- `lawyer_review_required INTEGER NOT NULL DEFAULT 0`
- `checklist TEXT NULL`: JSON of the verification checklist booleans plus the staff/time of each tick
- `stage2_opened_at`, `activated_at`, `membership_expires_at INTEGER NULL`
- `version INTEGER NOT NULL DEFAULT 0`: optimistic concurrency for transitions
- `created_at`, `updated_at`

**case_transitions** (append-only)
- `id PK`, `case_id FK`, `transition_id TEXT NOT NULL` (e.g. `T07`), `from_state TEXT NULL`, `to_state TEXT NOT NULL`, `closed_outcome TEXT NULL`
- `actor_type TEXT CHECK (actor_type IN ('member','staff','system'))`, `actor_id TEXT NULL`
- `reason_code TEXT NULL`, `notes_enc BLOB NULL` 🔒, `request_id TEXT`, `created_at INTEGER NOT NULL`

**callback_requests**: `id PK`, `case_id FK`, `account_id FK`, `window_start INTEGER`, `window_end INTEGER`, `created_at`, `handled_at NULL`, `handled_by FK NULL`. Partial unique index: one open request per case.

**call_logs** (append-only)
- `id PK`, `case_id FK`, `introduction_id FK NULL`, `staff_user_id FK NOT NULL`
- `direction TEXT CHECK (direction IN ('outbound','inbound'))`, `attempt_no INTEGER`
- `called_party TEXT CHECK (called_party IN ('submitter','subject','counterparty'))`
- `called_different_number INTEGER NOT NULL DEFAULT 0 CHECK (called_different_number IN (0,1))`: `1` when the call went to a phone number different from the submitter's registered number
- `outcome TEXT CHECK (outcome IN ('reached','no_answer','busy','switched_off','wrong_number','declined','callback_requested'))`
- `recording_notice_given INTEGER NOT NULL`, `recording_consent TEXT CHECK (recording_consent IN ('yes','no','not_recorded'))`
- `notes_enc BLOB NULL` 🔒, `started_at INTEGER NOT NULL`, `duration_s INTEGER NULL`, `next_callback_at INTEGER NULL`

### 3.4 Consent register

**consent_records** (append-only; the current consent is the latest row per `(profile_id, consent_type, scope_ref)`)
- `id PK`, `profile_id FK NOT NULL`, `case_id FK NULL`
- `consent_type TEXT CHECK (consent_type IN ('listing','cat_religion','cat_caste','cat_horoscope','cat_photos','cat_income','cat_family','share_details','call_recording','marketing'))`
- `scope_ref TEXT NOT NULL DEFAULT ''`: `introduction_id` for `share_details`; empty otherwise
- `status TEXT CHECK (status IN ('granted','withdrawn'))`
- `given_by TEXT CHECK (given_by IN ('subject','submitter'))`
- `method TEXT CHECK (method IN ('phone_call','in_app','written','in_person'))`
- `call_log_id FK NULL`, `recorded_by_staff_id FK NULL`, `recorded_via_account_id FK NULL`
- `called_different_number INTEGER NULL CHECK (called_different_number IN (0,1))`: records whether a subject-consent call went to a number different from the submitter's. Required (`IS NOT NULL`) when `method = 'phone_call'` and `consent_type IN ('listing','share_details')` and `status = 'granted'`. If `0` (same number), the DAL creates a `same_number_consent` risk flag and `desk_lead_review` staff alert.
- `notice_version TEXT NOT NULL`, `purpose_code TEXT NOT NULL`
- `evidence_note_enc BLOB NULL` 🔒, `created_at INTEGER NOT NULL`
- `CHECK (consent_type NOT IN ('listing','share_details') OR (given_by = 'subject' AND method <> 'in_app') OR status = 'withdrawn')`: listing and share consents must come from the subject on a call, written or in person
- `CHECK (method <> 'phone_call' OR call_log_id IS NOT NULL)`
- `CHECK (method <> 'phone_call' OR consent_type NOT IN ('listing','share_details') OR status <> 'granted' OR called_different_number IS NOT NULL)`

### 3.5 Payments (record-keeping only)

**plans**: `id PK`, `key UNIQUE`, `name`, `price_paise INTEGER CHECK (price_paise >= 0)`, `gst_rate_bp INTEGER`, `validity_days INTEGER`, `inclusions TEXT` (JSON), `is_public INTEGER`, `active INTEGER`, `sort_order`, `updated_by`, `updated_at`. **Empty until the owner supplies plans (OI-01).**

**payment_ledger_entries**
- `id PK`, `case_id FK NOT NULL`, `plan_id FK NOT NULL`
- `amount_paise INTEGER NOT NULL CHECK (amount_paise > 0)`
- `mode TEXT CHECK (mode IN ('upi','bank_transfer','cash'))`
- `transaction_ref TEXT NULL`: UTR / UPI reference only. **No payer account number, UPI ID, card data or screenshot columns exist.**
- `CHECK (mode = 'cash' OR transaction_ref IS NOT NULL)`
- `CHECK (transaction_ref IS NULL OR (transaction_ref NOT GLOB '*[^A-Za-z0-9]*' AND length(transaction_ref) BETWEEN 6 AND 30))`: alphanumeric only, which blocks pasted VPAs (`@`) and free text
- `received_on TEXT NOT NULL`
- `status TEXT CHECK (status IN ('recorded','verified','voided'))`
- `recorded_by FK NOT NULL`, `recorded_at`, `verified_by FK NULL`, `verified_at NULL`
- `CHECK (verified_by IS NULL OR verified_by <> recorded_by)`
- `CHECK (status = 'voided' OR ((status = 'verified') = (verified_by IS NOT NULL)))`
- `receipt_no TEXT NULL UNIQUE`, `notes TEXT NULL`, `void_reason TEXT NULL`, `amount_override_reason TEXT NULL`
- `CHECK` on `notes`, `void_reason`, and `amount_override_reason`: each must be `NULL` or, **after normalisation** (strip spaces, hyphens and dots, using nested `replace(replace(replace(col,' ',''),'-',''),'.','')`), satisfy `(norm NOT GLOB '*@*' AND norm NOT GLOB '*[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]*')`. This blocks pasted UPI IDs (`@`) and 9+ digit bank/card numbers, so `1234 5678 9012`, `1234-5678-9012` and `1234.5678.9012` are all rejected. The same normalisation runs in Zod **before** the digit and UPI checks (one shared function used by both app and migration SQL), with a UI warning next to each field. Tests must cover plain, spaced, hyphenated and dotted digit strings, and UPI-style text.
- **Void rule**: voiding a `verified` entry (or refund) requires a non-empty `void_reason` (`CHECK (status <> 'voided' OR (void_reason IS NOT NULL AND length(trim(void_reason)) > 0))`) and a second-person verification: `void_verified_by FK NULL`, `void_verified_at NULL`, with `CHECK (status <> 'voided' OR void_verified_by IS NULL OR void_verified_by <> voided_by)` and `voided_by FK NULL`. A void takes effect only when `void_verified_by` is set and differs from `voided_by`; the verification-immutability trigger permits a status change to `voided` only when these fields are valid. Refunds have the same columns and checks.
- **Triggers on `payment_ledger_entries`**: `BEFORE DELETE` calls `RAISE(ABORT, 'ledger entries cannot be deleted')`. `BEFORE UPDATE` when `OLD.status = 'verified'` blocks any change to `amount_paise`, `transaction_ref`, `received_on`, `recorded_by`, `verified_by`, or `verified_at` (`RAISE(ABORT)`), and allows `status` to transition only to `'voided'`.

**invoices**: `id PK`, `ledger_entry_id FK UNIQUE`, `invoice_no TEXT UNIQUE`, `fy TEXT`, `issued_at`, `buyer_name TEXT`, `taxable_paise`, `cgst_paise`, `sgst_paise`, `igst_paise`, `total_paise`, `pdf_file_key TEXT`. Format blocked on GSTIN and CA input (OI-06). `BEFORE DELETE` trigger calls `RAISE(ABORT, 'invoices cannot be deleted')`.

**refunds**: `id PK`, `ledger_entry_id FK`, `amount_paise CHECK (> 0)`, `mode`, `transaction_ref`, `reason`, `refunded_on`, `status CHECK (status IN ('recorded','verified','voided'))`, `recorded_by`, `verified_by`, `CHECK (verified_by IS NULL OR verified_by <> recorded_by)`, `credit_note_no UNIQUE NULL`. Same free-text `CHECK` on `reason`, `BEFORE DELETE` (`RAISE(ABORT)`), and `BEFORE UPDATE` lock after `verified` on `amount_paise`, `transaction_ref`, `refunded_on`, and `recorded_by`.

**doc_sequences**: `kind TEXT` (`receipt`,`invoice`,`credit_note`), `fy TEXT`, `next_no INTEGER`; `PRIMARY KEY (kind, fy)`. Incremented in the same transaction as the document, so numbers are gapless.

### 3.6 Files

**photos**
- `id PK`, `profile_id FK`, `file_key TEXT NOT NULL UNIQUE`, `wrapped_dek BLOB NOT NULL`
- `sha256 BLOB NOT NULL`, `phash INTEGER NOT NULL` (64-bit), `width`, `height`, `bytes`, `mime TEXT CHECK (mime IN ('image/webp','image/avif'))`
- `variants TEXT` (JSON: sizes/formats → file keys)
- `sort_order INTEGER`, `is_primary INTEGER`
- `moderation_status TEXT CHECK (moderation_status IN ('pending','approved','rejected'))`, `moderated_by FK NULL`, `moderated_at NULL`, `rejection_reason TEXT NULL`
- `rights_declared_at INTEGER NOT NULL`, `created_at`, `deleted_at NULL`

**photo_hash_bands**: `photo_id FK ON DELETE CASCADE`, `band INTEGER CHECK (band BETWEEN 0 AND 3)`, `value INTEGER` (16 bits); `PRIMARY KEY (band, value, photo_id)` WITHOUT ROWID. Any photo within Hamming distance ≤ 3 must share at least one band (pigeonhole), so one indexed lookup finds the candidates and exact Hamming distance is checked in memory.

**documents**: `id PK`, `profile_id FK`, `kind CHECK (kind IN ('biodata_pdf','horoscope'))`, `file_key`, `wrapped_dek`, `original_sha256`, `page_count`, `av_status CHECK (av_status IN ('pending','clean','infected','error'))`, `av_engine TEXT`, `moderation_status`, `moderated_by`, `rights_declared_at`, `created_at`, `deleted_at`

### 3.7 Matching and introductions

**suggestions**
- `id PK`, `case_id FK` (A's case), `profile_id FK` (A), `candidate_profile_id FK` (B), `candidate_case_id FK`
- `score INTEGER CHECK (score BETWEEN 0 AND 100)`, `score_breakdown TEXT` (JSON), `algorithm_version TEXT`
- `status TEXT CHECK (status IN ('proposed','sent','interested','passed','discarded','expired','withdrawn'))`
- `approved_by FK NULL`, `sent_at NULL`, `responded_at NULL`, `created_at`
- `UNIQUE (profile_id, candidate_profile_id)`, `CHECK (profile_id <> candidate_profile_id)`

**introductions**
- `id PK`, `suggestion_id FK UNIQUE`, `a_profile_id`, `b_profile_id`, `a_case_id`, `b_case_id`
- `pair_key TEXT NOT NULL UNIQUE`: `min(a,b) || ':' || max(a,b)`, so the same pair can never be introduced twice in either direction
- `state TEXT CHECK (state IN ('flagged','b_contacted','b_declined','consented','shared','meeting','closed'))`
- `a_consent_id FK→consent_records NULL`, `b_consent_id FK NULL`
- `details_shared_at NULL`, `shared_by FK NULL`
- `CHECK (details_shared_at IS NULL OR (a_consent_id IS NOT NULL AND b_consent_id IS NOT NULL))`
- `close_reason TEXT NULL`, `created_at`, `updated_at`, `closed_at`

**meetings**: `id PK`, `introduction_id FK`, `scheduled_at INTEGER`, `mode CHECK (mode IN ('office','other_venue','video','phone'))`, `location_note_enc` 🔒, `arranged_by FK`, `status CHECK (status IN ('scheduled','held','cancelled','no_show'))`, `a_outcome`, `b_outcome` (`proceeding|not_proceeding|undecided`), `outcome_notes_enc` 🔒, `follow_up_at NULL`, `created_at`, `updated_at`

### 3.8 Flags, notifications, enquiries, content, governance

- **duplicate_flags**: `id`, `profile_id`, `other_profile_id`, `kind CHECK (kind IN ('phone','photo','name_dob'))`, `distance INTEGER NULL`, `status CHECK (status IN ('open','dismissed','confirmed'))`, `reviewed_by`, `created_at`; `UNIQUE (profile_id, other_profile_id, kind)`
- **risk_flags**: `id`, `account_id`, `kind CHECK (kind IN ('many_profiles','detail_mismatch','wrong_number','abuse','sms_abuse','same_number_consent'))`, `detail TEXT`, `status`, `created_at`, `reviewed_by`
- **notification_templates**: `id`, `key UNIQUE`, `channel CHECK (channel IN ('sms','email','whatsapp','in_app'))`, `dlt_template_id NULL`, `body TEXT`, `allowed_vars TEXT` (JSON; only `otp`,`ref`,`sla`), `version`, `active`
- **notifications** (queue + delivery log): `id`, `account_id FK NULL`, `template_key`, `channel`, `vars TEXT` (JSON, allowlisted), `status CHECK (status IN ('queued','sending','sent','delivered','failed','suppressed'))`, `provider_message_id`, `attempts`, `next_attempt_at`, `error_code`, `created_at`, `sent_at`, `delivered_at`, `read_at`
- **notification_preferences**: `account_id`, `channel`, `category CHECK (category IN ('service','marketing'))`, `opted_out_at`; PK `(account_id, channel, category)`. OTP is always sent; service updates honour opt-out except legally required notices.
- **staff_alerts**: `id`, `kind CHECK (kind IN ('overdue_callback','sla_breach','member_interest','after_hours_access','refund_due','integrity_failure','sms_budget','backup_failure','desk_lead_review'))`, `target_role`, `case_id NULL`, `staff_user_id NULL`, `created_at`, `acknowledged_by`, `acknowledged_at`
- **webhook_events**: `id`, `provider`, `event_id`, `received_at`, `processed_at`; `UNIQUE (provider, event_id)`
- **event_enquiries**: `id`, `name TEXT`, `phone_hash`, `phone_enc` 🔒, `email_enc` 🔒, `event_type TEXT` (free text until the owner supplies types, OI-13), `event_date TEXT NULL`, `city TEXT NULL`, `message_enc` 🔒, `consent_at INTEGER NOT NULL`, `status CHECK (status IN ('new','contacted','quoted','won','lost','closed'))`, `assigned_to NULL`, `notes_enc` 🔒, `created_at`, `updated_at`, `ip_hash`
- **contact_messages**: same shape minus event fields, plus `topic`
- **lookup_items**: `id`, `list_key CHECK (list_key IN ('religion','caste','sub_caste','denomination','education_level','occupation','state','city','mother_tongue','language','nakshatra','rashi','complexion','body_type','employment_type'))`, `parent_id NULL FK→lookup_items`, `label_en`, `label_te NULL`, `label_hi NULL`, `rank INTEGER`, `active INTEGER`, `updated_at`; `UNIQUE (list_key, parent_id, label_en)`
- **settings**: `key TEXT PK`, `value TEXT` (JSON, Zod-validated per key), `updated_by`, `updated_at`. Keys include `min_age_female`, `min_age_male`, `sla.*`, `max_call_attempts`, `office_hours`, `retention.*`, `otp.*`, `sms_daily_budget`, `intro_parallel_cap`.
- **content_pages** (`slug`, `locale`, `title`, `body_md`, `status`, `updated_by`, `updated_at`; UNIQUE `(slug, locale)`), **faq_items**, **success_stories** (`consent_evidence_ref TEXT NOT NULL`, `published`): created empty and never seeded with invented text.
- **privacy_requests**: `id`, `account_id`, `profile_id NULL`, `kind CHECK (kind IN ('export','correction','delete_profile','delete_account'))`, `details_enc` 🔒, `status CHECK (status IN ('requested','in_progress','completed','rejected'))`, `legal_hold_reason NULL`, `requested_at`, `completed_at`, `handled_by`
- **data_exports**: `id`, `privacy_request_id`, `file_key`, `wrapped_dek`, `expires_at`, `downloaded_at`
- **retention_runs**: `id`, `job_key`, `mode CHECK (mode IN ('preview','execute'))`, `preview_run_id NULL`, `started_by NULL`, `started_at`, `finished_at`, `candidate_count`, `affected_count`, `report TEXT` (JSON, IDs only)
- **cache_versions**: `tag TEXT PK`, `version INTEGER`: cross-process cache invalidation
- **audit_log** (append-only, hash-chained): `id INTEGER PRIMARY KEY` (internal ordering only, never exposed), `at`, `actor_type`, `actor_id`, `action TEXT` (e.g. `profile.full_view`, `consent.record`, `ledger.verify`, `staff.role_change`, `auth.login_failed`, `authz.denied`, `export.create`, `deletion.execute`), `entity_type`, `entity_id`, `case_id NULL`, `outcome CHECK (outcome IN ('success','denied','failure'))`, `ip_hash`, `request_id`, `after_hours INTEGER`, `metadata TEXT` (redacted JSON), `prev_hash BLOB`, `hash BLOB`
- **profile_search_fts**: `CREATE VIRTUAL TABLE profile_search_fts USING fts5(subject_name, ref_code, content='', contentless_delete=1, tokenize='unicode61 remove_diacritics 2')`, kept in sync by DAL writes (rowid mapping table `profile_search_map(profile_id PK, fts_rowid UNIQUE)`). Contentless mode avoids storing a second plaintext copy of the name column (tokens remain, inside the encrypted file). Needs SQLite ≥ 3.43; Phase 2 verifies the bundled version.

---

## 4. Constraints and triggers summary

| Rule | Mechanism |
|---|---|
| One open case per profile | `CREATE UNIQUE INDEX ux_cases_open_profile ON cases(profile_id) WHERE state <> 'Closed'` |
| Closed ⇔ outcome present | CHECK on `cases` |
| Verifier ≠ recorder (ledger, refunds) | CHECK + DAL |
| No payer instrument data | No columns exist; `transaction_ref`, `notes`, `void_reason`, `amount_override_reason` (and `refunds.reason`) CHECKs + Zod block UPI IDs, bank account numbers, and card numbers |
| No DELETE on financial tables | `BEFORE DELETE` triggers (`RAISE(ABORT)`) on `payment_ledger_entries`, `refunds`, `invoices` |
| Verified ledger fields immutable | `BEFORE UPDATE` triggers lock `amount_paise`, `transaction_ref`, `received_on`/`refunded_on`, and `recorded_by` when `OLD.status = 'verified'` |
| Same-number subject consent flagged | `called_different_number` recorded on `call_logs` & `consent_records`; `0` triggers `same_number_consent` risk flag + `desk_lead_review` alert |
| Details shared only after both consents | CHECK on `introductions` + DAL |
| Listing/share consent from the subject, not in-app | CHECK on `consent_records` |
| Active staff must have MFA | CHECK on `staff_users` |
| Append-only history | `BEFORE UPDATE/DELETE` triggers on `case_transitions`, `consent_records`, `call_logs`, `audit_log` |
| Pair introduced at most once | UNIQUE `introductions.pair_key`, UNIQUE `suggestions(profile_id, candidate_profile_id)` |
| One open callback request per case | `UNIQUE INDEX ... ON callback_requests(case_id) WHERE handled_at IS NULL` |
| Unique UTR per mode (blocks reuse) | `UNIQUE INDEX ux_ledger_ref ON payment_ledger_entries(mode, transaction_ref) WHERE transaction_ref IS NOT NULL AND status <> 'voided'` |
| `is_matchable` only from the state machine | DAL-only write path; test asserts no other writer |

---

## 5. Index plan (each index → the query it serves)

All plans will be checked with `EXPLAIN QUERY PLAN` against the 100k-profile fake seed in Phase 5, and the output will be attached to PERFORMANCE.md. A "hot path" is any query listed here; none may show `SCAN <table>` without `USING INDEX`.

| Index | Definition | Serves |
|---|---|---|
| ux_accounts_phone | `accounts(phone_hash)` UNIQUE | OTP login lookup; staff phone search (keyed hash of typed number) |
| ux_member_sessions_token | `member_sessions(token_hash)` UNIQUE | Every member request |
| ix_member_sessions_account | `member_sessions(account_id) WHERE revoked_at IS NULL` | Sessions page, revoke all |
| ux_staff_sessions_token | `staff_sessions(token_hash)` UNIQUE | Every staff request |
| ix_otp_phone_created | `otp_challenges(phone_hash, created_at)` | Rate-limit + latest challenge |
| ix_otp_expires | `otp_challenges(expires_at)` | Cleanup job |
| ix_profiles_account | `profiles(account_id) WHERE deleted_at IS NULL` | Member dashboard "my profiles"; many-profiles risk check |
| ix_profiles_dupkey | `profiles(dup_key_hash)` | Duplicate detection (name+DOB) |
| **ix_profiles_match** | `profiles(gender, religion_id, marital_status, birth_ym) WHERE is_matchable = 1` | Matching hard filters (equality → IN → range order) |
| ix_profiles_match_caste | `profiles(gender, caste_id, birth_ym) WHERE is_matchable = 1` | Matching when caste is strict |
| ix_profiles_match_denom | `profiles(gender, denomination_id, birth_ym) WHERE is_matchable = 1` | Matching when denomination is strict |
| ix_profiles_match_city | `profiles(gender, city_id, birth_ym) WHERE is_matchable = 1` | Matching when location is strict |
| ux_cases_ref | `cases(ref_code)` UNIQUE | Staff lookup by reference quoted on a call |
| ux_cases_open_profile | `cases(profile_id) WHERE state <> 'Closed'` UNIQUE | Constraint + current case lookup |
| ix_cases_account | `cases(account_id, created_at)` | Member dashboard timelines |
| **ix_cases_queue_new** | `cases(created_at, id) WHERE state IN ('Submitted','DeskCallPending') AND assigned_desk_id IS NULL` | Desk "new cases" queue, keyset pagination |
| **ix_cases_callbacks** | `cases(next_callback_at, id) WHERE state IN ('DeskCallPending','Called') AND next_callback_at IS NOT NULL` | "Callbacks due" and overdue highlighting |
| ix_cases_desk_assigned | `cases(assigned_desk_id, state, next_callback_at)` | "My cases" for desk staff |
| ix_cases_mm_assigned | `cases(assigned_matchmaker_id, state, updated_at)` | "My cases" for matchmakers |
| ix_cases_state_updated | `cases(state, updated_at)` | Admin filters by status; review queue (`Stage2Received`) |
| ix_cases_sla | `cases(sla_due_at) WHERE state <> 'Closed' AND sla_due_at IS NOT NULL` | SLA scan job |
| ix_cases_expiry | `cases(membership_expires_at) WHERE state <> 'Closed' AND membership_expires_at IS NOT NULL` | Expiry job |
| ix_case_transitions_case | `case_transitions(case_id, created_at)` | Case timeline |
| ix_call_logs_case | `call_logs(case_id, started_at DESC)` | Last call per case (correlated subquery, LIMIT 1) |
| ix_call_logs_staff | `call_logs(staff_user_id, started_at)` | Staff activity report |
| ix_consents_lookup | `consent_records(profile_id, consent_type, scope_ref, created_at DESC)` | Current-consent check (guards T07/T20/T27); consent register |
| ix_ledger_case | `payment_ledger_entries(case_id, status)` | T12 guard; case payment status |
| ix_ledger_status_date | `payment_ledger_entries(status, received_on)` | Verification queue; reconciliation |
| ux_ledger_ref | (see §4) | UTR reuse detection |
| ix_photos_profile | `photos(profile_id, sort_order) WHERE deleted_at IS NULL` | Batched `IN (...)` photo fetch for lists |
| ix_photos_moderation | `photos(created_at) WHERE moderation_status = 'pending' AND deleted_at IS NULL` | Moderation queue |
| ix_photos_sha | `photos(sha256)` | Exact duplicate |
| pk photo_hash_bands | `(band, value, photo_id)` | Near-duplicate candidates |
| ix_documents_profile | `documents(profile_id) WHERE deleted_at IS NULL` | Profile review |
| ix_suggestions_case | `suggestions(case_id, status, created_at)` | Member suggestions list; T23 check |
| ix_suggestions_candidate | `suggestions(candidate_profile_id)` | Reverse-direction exclusion in matching |
| ix_suggestions_proposed | `suggestions(created_at) WHERE status = 'proposed'` | Matchmaker approval queue |
| ix_intro_a | `introductions(a_case_id, state)` | Case detail |
| ix_intro_b | `introductions(b_case_id, state)` | Case detail; A4 cap check |
| ix_intro_open | `introductions(state, updated_at) WHERE state IN ('flagged','b_contacted','consented','shared','meeting')` | Desk introductions queue |
| ix_meetings_upcoming | `meetings(scheduled_at) WHERE status = 'scheduled'` | Meetings calendar |
| ix_meetings_intro | `meetings(introduction_id)` | Introduction detail |
| ix_notifications_inbox | `notifications(account_id, created_at DESC) WHERE channel = 'in_app'` | Member notifications |
| ix_notifications_queue | `notifications(next_attempt_at) WHERE status IN ('queued','failed')` | Dispatcher |
| ix_staff_alerts_open | `staff_alerts(target_role, created_at) WHERE acknowledged_at IS NULL` | Desk alert badge |
| ix_audit_entity | `audit_log(entity_type, entity_id, at)` | Audit viewer by record |
| ix_audit_actor | `audit_log(actor_id, at)` | Audit viewer by staff |
| ix_audit_action | `audit_log(action, at)` | Audit viewer by action; security reports |
| ix_enquiries_status | `event_enquiries(status, created_at)` | Lead list |
| ix_contact_status | `contact_messages(status, created_at)` | Messages list |
| ix_lookup_list | `lookup_items(list_key, parent_id, rank) WHERE active = 1` | Dropdown lists (cached) |
| ix_drafts_updated | `intake_drafts(updated_at)` | 90-day abandonment purge |
| ix_privacy_requests | `privacy_requests(status, requested_at)` | Admin request queue |
| FTS5 | `profile_search_fts` | Staff name / ref search (sanitised MATCH) |

### 5.1 Query budgets (enforced by query-counter tests; constant regardless of page size)

| Endpoint | Budget | Queries |
|---|---|---|
| Desk queue page (new or callbacks) | 3 | session; queue rows JOIN profiles JOIN accounts with correlated last-call subquery and consent EXISTS; open alerts count |
| Case detail (staff) | 6 | session; case+profile+account; transitions; call logs; consents (latest per type); ledger status |
| Member dashboard | 4 | session; profiles JOIN open cases; unread notification count; open suggestions count per case (GROUP BY) |
| Member suggestions list | 3 | session; suggestions JOIN candidate profiles (summary columns only) JOIN lookup labels from cache; consent check batched with `IN` |
| Matching candidates | 4 | see TRD §9 |
| Moderation queue | 3 | session; pending photos JOIN profiles; batched case states `IN (...)` |
| Ledger list | 3 | session; entries JOIN cases JOIN plans JOIN staff names; totals aggregate |
| Introductions queue | 3 | session; introductions JOIN both cases/profiles (masked); last call per introduction (correlated) |

### 5.2 Example: desk callbacks query (shape, not final code)

```sql
SELECT c.id, c.ref_code, c.state, c.call_attempts, c.next_callback_at, c.sla_due_at,
       p.subject_name, p.relationship, a.phone_last4,
       (SELECT cl.outcome FROM call_logs cl
         WHERE cl.case_id = c.id ORDER BY cl.started_at DESC LIMIT 1) AS last_outcome,
       (SELECT cr.status FROM consent_records cr
         WHERE cr.profile_id = p.id AND cr.consent_type = 'listing' AND cr.scope_ref = ''
         ORDER BY cr.created_at DESC LIMIT 1) = 'granted' AS has_listing_consent
FROM cases c
JOIN profiles p ON p.id = c.profile_id
JOIN accounts a ON a.id = c.account_id
WHERE c.state IN ('DeskCallPending','Called')
  AND c.next_callback_at IS NOT NULL
  AND (c.next_callback_at, c.id) > (?, ?)          -- keyset cursor
  AND (? = 1 OR c.assigned_desk_id = ?)             -- scope injected by the DAL
ORDER BY c.next_callback_at, c.id
LIMIT ?;
```

Both correlated subqueries are answered by `ix_call_logs_case` and `ix_consents_lookup` with `LIMIT 1` per row (no N+1 round-trips). The outer query uses `ix_cases_callbacks`.

---

## 6. Migrations

- `drizzle-kit generate` produces numbered SQL files in `/src/server/db/migrations` from the TypeScript schema. Partial indexes, triggers, CHECKs that Drizzle cannot express, and FTS5 tables go in hand-written SQL migration files in the same sequence.
- Migrations are applied at start-up by the app through `migrate()` on the keyed SQLCipher connection, inside a transaction, **after** an automatic pre-migration backup.
- Migrations only move forward. Rollback means restoring the pre-migration backup (documented). Each migration has a test that applies it to a copy of the previous schema seeded with fixtures.
- Seed data: roles (4), settings defaults, notification templates (texts from PRD §7, pending DLT approval), lookup lists **for owner review** (OI-19). No plans, FAQ, stories or pages are seeded.

---

## 7. Data minimisation notes (input to the Phase 3B audit)

- No payer financial instruments, no call recordings, no ID-document images (Aadhaar/PAN) are collected. If the owner wants ID verification, it needs a separate legal review (OI-47).
- IP addresses are stored only as keyed hashes. User agents are reduced to summaries.
- Exact address and contact numbers are never shown to other members through the system.
- Income is optional and encrypted, and it is not used in matching.
