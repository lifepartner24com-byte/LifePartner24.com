-- Phase 3B: Public forms, gated editorial content tables, and email verification tokens
-- Note: content_pages, faq_items, success_stories, and plans are intentionally created EMPTY (FR-002).

CREATE TABLE IF NOT EXISTS event_enquiries (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone_hash BLOB NOT NULL,
  phone_enc BLOB NOT NULL,
  email_enc BLOB,
  event_type TEXT NOT NULL,
  event_date TEXT,
  city TEXT,
  message_enc BLOB NOT NULL,
  consent_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new','contacted','quoted','won','lost','closed')),
  assigned_to TEXT REFERENCES staff_users(id),
  notes_enc BLOB,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ip_hash BLOB NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_enquiries_status ON event_enquiries(status, created_at);

CREATE TABLE IF NOT EXISTS contact_messages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone_hash BLOB NOT NULL,
  phone_enc BLOB NOT NULL,
  email_enc BLOB,
  topic TEXT NOT NULL,
  message_enc BLOB NOT NULL,
  consent_at INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new','contacted','quoted','won','lost','closed')),
  assigned_to TEXT REFERENCES staff_users(id),
  notes_enc BLOB,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ip_hash BLOB NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_contact_status ON contact_messages(status, created_at);

CREATE TABLE IF NOT EXISTS content_pages (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'en',
  title TEXT NOT NULL,
  body_md TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','published')),
  updated_by TEXT REFERENCES staff_users(id),
  updated_at INTEGER NOT NULL,
  UNIQUE (slug, locale)
);

CREATE TABLE IF NOT EXISTS faq_items (
  id TEXT PRIMARY KEY,
  locale TEXT NOT NULL DEFAULT 'en',
  category TEXT NOT NULL DEFAULT 'general',
  question TEXT NOT NULL,
  answer_md TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
  updated_by TEXT REFERENCES staff_users(id),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS success_stories (
  id TEXT PRIMARY KEY,
  locale TEXT NOT NULL DEFAULT 'en',
  title TEXT NOT NULL,
  summary_md TEXT NOT NULL,
  consent_evidence_ref TEXT NOT NULL,
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
  updated_by TEXT REFERENCES staff_users(id),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS email_verification_tokens (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email_hash BLOB NOT NULL,
  email_enc BLOB NOT NULL,
  token_hash BLOB NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_email_verif_account ON email_verification_tokens(account_id, created_at DESC);
