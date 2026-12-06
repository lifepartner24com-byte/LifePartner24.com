-- Phase 6: Password-based User Auth, Password Reset Tokens, Public Showcase Opt-In, Single-Admin Cleanup

ALTER TABLE accounts ADD COLUMN full_name TEXT NOT NULL DEFAULT '';
ALTER TABLE accounts ADD COLUMN password_hash TEXT NULL;
ALTER TABLE accounts ADD COLUMN failed_logins INTEGER NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN locked_until INTEGER NULL;
ALTER TABLE accounts ADD COLUMN terms_accepted_at INTEGER NULL;

CREATE UNIQUE INDEX IF NOT EXISTS ux_accounts_email_hash
  ON accounts(email_hash)
  WHERE email_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash BLOB NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  consumed_at INTEGER NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS ix_password_reset_account
  ON password_reset_tokens(account_id, created_at DESC);

ALTER TABLE profiles ADD COLUMN showcase_public INTEGER NOT NULL DEFAULT 0 CHECK (showcase_public IN (0,1));

CREATE INDEX IF NOT EXISTS ix_profiles_showcase
  ON profiles(is_matchable, showcase_public, updated_at DESC)
  WHERE deleted_at IS NULL AND paused_at IS NULL;

-- Remove obsolete OTP challenges table
DROP TABLE IF EXISTS otp_challenges;
DROP TABLE IF EXISTS staff_setup_tokens;
