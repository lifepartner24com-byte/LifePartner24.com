# Lifepartner24: Security Architecture, Threat Model & Verification (`SECURITY.md`)

| Field | Value |
|---|---|
| Status | Phase 2 STRIDE, desktop risk table, and breach template added; Phase 2/5 test evidence populated only after real test runs |
| Last updated | 2026-12-04 |
| Related | [PRD.md](PRD.md), [TRD.md](TRD.md), [APP_FLOW.md](APP_FLOW.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [DECISIONS.md](DECISIONS.md), [DEPLOYMENT_AND_BACKUP.md](DEPLOYMENT_AND_BACKUP.md) |

---

## 1. Plain-Language Limitations & Assumptions

### 1.1 Age & Identity Verification Limitation

- **Ages and dates of birth are self-declared and are NOT ID-verified.** Lifepartner24 does not collect Aadhaar, PAN, passport, or other government-issued identity documents (`OI-47`).
- Minimum-age thresholds (default 18 for women, 21 for men; `OI-15`) are enforced on the client and server against the declared DOB at Stage 1 intake and on every subsequent DOB edit, and are verbally confirmed during the registration desk verification call (`FR-083`).
- If a submitter declares that the subject cannot consent for themselves, the case is flagged `lawyer_review_required` and blocked from `ConsentVerified` pending lawyer-defined handling (`OI-30`).

### 1.2 SQLite Single-Writer & No Row-Level Security Disclosure

- SQLite 3 (WAL mode via `better-sqlite3-multiple-ciphers`) supports **one writer at a time** and provides **no database-engine row-level security (RLS)**.
- Data isolation is therefore enforced by a **mandatory principal-scoped Data-Access Layer (DAL)** (`src/server/dal/**`), backed by ESLint `no-restricted-imports`, a Vitest import-graph architecture test, and database-level `CHECK` constraints, partial unique indexes, and `BEFORE UPDATE/DELETE` triggers.
- **Growth migration trigger:** As monthly registrations, concurrent staff headcount, or match dataset size grow beyond single-desktop capacity (e.g., `> 10` concurrent staff writers or sustained `SQLITE_BUSY` / p95 queue latency above target), **migrating to a managed relational database (such as managed PostgreSQL in an Indian region with native RLS and multi-writer concurrency) is strongly recommended.**

---

## 2. Core Security Controls (Approved Design Baseline)

| Control Area | Requirement / Design |
|---|---|
| **Edge & Transport** | Public traffic via Cloudflare WAF + Turnstile + Cloudflare Tunnel (no inbound router ports; origin bound to `127.0.0.1`). Staff host (`desk.lifepartner24.com`) additionally protected by Cloudflare Access (**one-time PIN by staff email**, [ADR-001](DECISIONS.md)) and app-side `Cf-Access-Jwt-Assertion` verification. |
| **CSP & Headers** | Option A nonce-based CSP everywhere (`'strict-dynamic'`, `frame-ancestors 'none'`, Turnstile host only; [ADR-002](DECISIONS.md)), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, restrictive `Permissions-Policy`, HSTS, COOP/CORP. |
| **Member Auth** | Mobile OTP only (6-digit HMAC-hashed code, 5 min expiry, max 5 attempts, Turnstile, per-number & per-IP rate limits, `SMS_DAILY_BUDGET` env circuit breaker with conservative default per [ADR-003](DECISIONS.md)). Opaque 256-bit sessions in `__Host-lp_sid` (`HttpOnly; Secure; SameSite=Lax`). |
| **Staff Auth & MFA** | Cloudflare Access JWT + username/password (Argon2id + HIBP k-anonymity breached-password check + lockout/backoff) + mandatory RFC 6238 TOTP (replay-protected via `mfa_last_step`) + single-use Argon2id recovery codes. Opaque sessions in `__Host-lp_staff` (`SameSite=Strict`). First-run setup forces strong password + MFA; zero default credentials. |
| **Authorization (Least Privilege)** | Server-side matrix (`P01`–`P45`) enforced in DAL. Registration Desk has **no access** to `P06` (full Stage 2 profile); Matchmaker has **no access** to `P07` (phone reveal); both kept as owner options under `OI-36`. Bulk member export (`P45`) does not exist. |
| **Consent Verification** | Append-only `consent_records`. When recording subject listing/share consent by phone, staff record `called_different_number`; if the call went to the same number as the submitter's (`0`), the case is automatically flagged for desk-lead review (`same_number_consent` + `desk_lead_review` alert). |
| **Offsite Payment Guard** | Zero payment collection/gateways on site. Ledger free-text fields (`notes`, `void_reason`, `amount_override_reason`) plus `transaction_ref` reject UPI IDs, bank account numbers, and card numbers via shared normaliser (strip spaces/hyphens/dots) + Zod + SQLite `CHECK`, with UI warnings. `BEFORE DELETE` triggers block deletion on `payment_ledger_entries`, `refunds`, and `invoices`; `BEFORE UPDATE` triggers lock `amount_paise`, `transaction_ref`, `received_on`, and `recorded_by` after verification; voiding requires non-empty `void_reason` and second-person verification (`void_verified_by <> voided_by`). |
| **Encryption at Rest** | SQLCipher (AES-256) for SQLite DB; AES-256-GCM field-level encryption for phones, DOB, income, horoscope, family, address, and free-text notes; per-file AES-256-GCM envelope encryption + OS volume encryption (BitLocker on Pro/Enterprise, `OI-24`). |

---

## 3. Desktop-Hosting Risk Table

| Risk | Impact | Mitigation | Residual Risk |
|---|---|---|---|
| **Power or internet outage** | Site/desk unavailable during outage; potential abrupt power loss mid-write | Sine-wave UPS covering desktop + router; BIOS AC recovery; SQLite WAL mode (`synchronous=NORMAL`) + daily `PRAGMA integrity_check`; honest availability disclosure (`NFR-06`, no fake uptime SLA). | Expected downtime during prolonged ISP/power failure. |
| **Disk / SSD failure** | Loss of DB and uploaded files | Hourly `BACKUP_KEY`-encrypted backups to a second physical drive (`RPO 1h`) + nightly off-machine encrypted backup (`RPO 24h`) + quarterly tested restore drill (`RTO < 4h`). | Up to 1h (local) / 24h (off-machine) recent writes lost in catastrophic dual-disk loss. |
| **Physical theft of desktop** | Unauthorized physical access to PII and photos | Full-disk encryption (BitLocker on Pro/Enterprise or VeraCrypt volume) + SQLCipher DB encryption + per-file AES-256-GCM DEKs + keys loaded via DPAPI/Credential Manager (never plaintext in repo); physical lock/office access control (`OI-24`). | Low if powered off/locked; mitigated by OS auto-lock and DPAPI key binding. |
| **Malware on host** | Process memory / active key inspection | Least-privilege dedicated service account, Windows Defender real-time protection + AV scan hook on uploads, PDF CDR by rasterization, minimal installed software, regular OS patching. | Local compromise of live runtime still threatens active memory; mitigated by host hardening. |
| **Ransomware** | Encryption/destruction of live DB, files, and connected backup drive | Off-machine encrypted backup target (`OI-26`) disconnected/immutable from the host write path; restricted NTFS ACLs on DB/file dirs; no SMB file sharing or open inbound ports. | Local live + attached backup could be hit; off-machine immutable copy protects recovery. |
| **Operator error** | Accidental deletion, wrong config, broken restart | Non-technical runbook (`DEPLOYMENT_AND_BACKUP.md`), automatic pre-migration backups, WinSW/NSSM service auto-restart, confirmation modals + typed confirm on retention/deletions, `BEFORE DELETE` financial triggers. | Human mistakes in Windows administration still possible; mitigated by tested restore script. |
| **Insider misuse (staff)** | Unauthorized snooping, bulk data theft, payment ledger fraud | Least-privilege permission matrix (`P01`–`P45`), Desk `✗` on `P06`, Matchmaker `✗` on `P07`, no bulk export (`P45`), logged & watermarked full-profile views, after-hours alerts, hash-chained `audit_log`, two-person ledger verification & void verification. | Authorised viewer photographing screen; mitigated by watermarks and audit alerts. |

---

## 4. STRIDE Threat Model

| Threat Category | Target / Flow | Threat Example | Control |
|---|---|---|---|
| **Spoofing** | Member OTP / Staff Login | Attacker guesses OTP or replays Access JWT / staff session | 6-digit HMAC OTP (5 attempts, 5m expiry, Turnstile), Access JWT verified via JWKS/aud, Argon2id + mandatory TOTP with replay step tracking, opaque 256-bit `__Host-` cookies rotated on login. |
| **Tampering** | Ledger, Consents, Case State, Uploads | Changing verified payment amount, forging state transition, polyglot upload | `BEFORE UPDATE/DELETE` DB triggers, `version` optimistic concurrency, T01–T36 state-machine guards, magic-byte validation + `sharp` re-encoding + AV scan + PDF rasterization. |
| **Repudiation** | Staff verification call, consent, payment | Staff or member denies consent or ledger entry | Append-only `call_logs`, `consent_records` (`called_different_number`), `case_transitions`, and hash-chained `audit_log` (`prev_hash` -> `hash`). |
| **Information Disclosure** | Direct DB access, IDOR, notifications, logs | Member A reads Member B's case; PII leaked in SMS or logs | SQLCipher + field AES-GCM + per-file DEK; principal-scoped DAL (`WHERE account_id = ?`) + uniform `NotFound`; template-only `{otp}/{ref}/{sla}` notifications; `pino` redaction. |
| **Denial of Service** | OTP SMS budget, upload bombs, heavy queries | Attacker pumps OTP SMS bill or uploads 100 MP bomb | `SMS_DAILY_BUDGET` circuit breaker + per-phone/IP rate limits; 10 MB upload cap + 40 MP `sharp` pixel cap; indexed keyset queries (`EXPLAIN QUERY PLAN`). |
| **Elevation of Privilege** | Host bypass, role bypass, SSRF | Member accesses `/desk/*`; Desk reads Stage 2; internal fetch probes metadata | `src/proxy.ts` host isolation (`404` cross-host), server-side `P01`–`P45` matrix in DAL, ESLint + AST arch test, allowlisted SSRF-safe `fetch` blocking private/loopback/link-local ranges. |

---

## 5. Breach-Response Plan Template (`OI-50`, Draft for Owner & Lawyer Review)

1. **Detect & Contain (0–2 hours):** Admin acknowledges `integrity_failure` / unauthorized access alert, revokes active sessions (`member_sessions` / `staff_sessions`), disables affected staff accounts or rotates compromised secrets (`FIELD_KEYS` new version, `URL_SIGNING_KEY`, `DB_KEY`), and preserves `audit_log` + Windows logs.
2. **Assess Scope (2–12 hours):** Identify affected records via `audit_log` and access logs; confirm whether encrypted data at rest (`DB_KEY` / `FILE_KEK`) was exposed in plaintext or only ciphertext.
3. **Notify Authorities & Individuals (per DPDP Act 2023 timelines — Lawyer to insert exact statutory SLA & Data Protection Board portal/officer contacts under `OI-50`):** Prepare plain-language notice describing nature of breach, data categories affected, mitigation steps taken, and Grievance Officer contact (`OI-07`).
4. **Post-Incident Review:** Patch root cause, execute restore verification if integrity affected, log findings.

---

## 6. Security Verification Evidence Table (19 Controls)

| # | Control | Target Phase | Status | Evidence (filled only from real test runs) |
|---|---|---|---|---|
| 1 | SQL injection & FTS5 `MATCH` sanitization | 2 / 5 | Phase 2 Verified (Drizzle + FTS5) | Drizzle parameterized queries everywhere; `tests/db/sqlcipher-and-triggers.test.ts` verified `sanitizeFtsMatchQuery` strips FTS operators and executes safely against `profile_search_fts` (`20/20` Vitest pass). |
| 2 | XSS escaping, safe JSX rendering, nonce CSP & security headers | 2 / 4 / 5 | Phase 5 Verified | `tests/security/proxy-csp-headers.test.ts` verified per-request unique nonce CSP (`'strict-dynamic'`, `frame-ancestors 'none'`), `nosniff`, `Referrer-Policy`, `COOP`, `no-store`, and spoofed `x-nonce` stripping. Dynamic Markdown pages (`/about`, `/faq`, `/success-stories`) render escaped plain paragraphs cleanly via React JSX without `dangerouslySetInnerHTML`. |
| 3 | CSRF (SameSite + token + Origin/Host check) | 2 / 5 | Phase 2 Verified | `tests/security/otp-auth.test.ts` verified `deriveCsrfToken`/`verifyCsrfToken` (`timingSafeEqual`) and `verifyOriginAndHost` rejecting foreign `Origin`. |
| 4 | Opaque server-side sessions (`__Host-`, rotation, no web storage) | 2 / 5 | Phase 2 Verified | `tests/security/otp-auth.test.ts` & `staff-auth-and-mfa.test.ts` verified SHA-256 `token_hash` storage, login session rotation, revocation, and role-change session revocation. |
| 5 | Staff passwords (Argon2id, HIBP k-anonymity, lockout, generic errors) | 2 / 5 | Phase 2 Verified | `tests/security/staff-auth-and-mfa.test.ts` verified `@node-rs/argon2` (`m=64 MiB, t=3, p=1`), HIBP k-anonymity breached-password rejection, 5-failure exponential lockout, and generic `"Invalid credentials"`. |
| 6 | Mandatory staff TOTP + recovery codes + replay guard | 2 / 5 | Phase 2 Verified | `tests/security/staff-auth-and-mfa.test.ts` verified `otpauth` RFC 6238 validation, same-step replay rejection (`mfaLastStep`), and single-use Argon2id recovery codes. |
| 7 | Server-side authorization & DAL isolation (ESLint + AST + negative tests) | 2 / 3A / 5 | Phase 3A Verified | `dal-boundary.test.ts` verified `ts-morph` import graph, `Principal` first-arg contract, zero gateway packages, and ESLint `no-restricted-imports` error (incl. catching `manualOffsiteLedger.ts` type import). `authorization-and-consents.test.ts`, `otp-auth.test.ts`, `staff-auth-and-mfa.test.ts`, and `matching-and-offsite-guard.test.ts` verified all `P01`–`P45` role boundaries, `Desk` denied `P06`, `Matchmaker` denied `P07`, unassigned case rejection (`P11`), and IDOR `NotFoundError`. |
| 8 | Rate limiting (429 + `Retry-After`) & `SMS_DAILY_BUDGET` breaker | 2 / 5 | Phase 2 Verified | `tests/security/otp-auth.test.ts` verified 5-attempt OTP burn, `SMS_DAILY_BUDGET` 80% admin alert + 100% breaker, and `RateLimitError`. |
| 9 | Secure file upload pipeline (magic bytes, EXIF strip, AV, PDF CDR, signed URL) | 3A / 5 | Phase 3A Verified | `tests/phase3a/upload-pipeline.test.ts` verified magic-byte rejection of HTML/JS polyglots, `< 600px` rejection, `sharp` EXIF/GPS strip, encrypted WebP/AVIF outside web root, duplicate dHash band flagging, EICAR AV rejection, `> 10`-page PDF rejection, `pdfjs-dist` + `@napi-rs/canvas` PDF CDR rasterization to encrypted WebP, session-bound HMAC signed URL rejection across sessions, `Sec-Fetch-Site: cross-site` hotlink block, expiry, and mutual-consent visibility gating. |
| 10 | CORS explicit allowlist (no wildcard with credentials) | 2 / 5 | Phase 2 Verified | Same-origin only (`verifyOriginAndHost`); zero wildcard CORS headers in routes or `next.config.ts`. |
| 11 | Secrets hygiene (`.env` gitignored, Zod loader, no client secrets) | 2 / 5 | Phase 2 Verified | `.gitignore` excludes `.env`/`.env.*`/keys; `tests/security/crypto-and-ssrf.test.ts` verified `parseEnv` rejects weak/unsafe prod configs. |
| 12 | Webhook signature verification (`timingSafeEqual`) & replay table | 3A / 5 | Schema & Service Baseline Verified | `webhook_events` idempotency table created in `0001_phase3a.sql`; `timingSafeEqualBuffers`/`Strings` + `verifyTurnstileToken` verified in `crypto-and-ssrf.test.ts` (live SMS DLT delivery webhooks deferred until owner selects SMS vendor `OI-25`). |
| 13 | SSRF-safe outbound `fetch` (allowlist, private IP block, redirect check) | 2 / 5 | Phase 2 Verified | `tests/security/crypto-and-ssrf.test.ts` verified blocking HTTP, raw IPs, `127.0.0.1`, `10.x`, `172.16.x`, `192.168.x`, `169.254.169.254`, `100.64.x`, `::1`, unallowlisted hosts, and unsafe redirects. |
| 14 | Production source maps off, no debug endpoints/stack traces | 2 / 5 | Phase 2 Verified | `next.config.ts` sets `productionBrowserSourceMaps: false`, `poweredByHeader: false`; `npm run build` exited `0`; API routes return generic JSON errors. |
| 15 | No default credentials; first-run setup forces strong password + MFA | 2 / 5 | Phase 2 Verified | `tests/security/staff-auth-and-mfa.test.ts` verified `createSetupToken` + `setupFirstAdmin` enforces strong/non-breached password + TOTP + recovery codes and permanently disables after first admin (`ConflictError`). |
| 16 | Structured `pino` redaction + hash-chained `audit_log` | 2 / 5 | Phase 5 Verified | `src/server/security/logger.ts` redacts PII/secrets; `staff-auth-and-mfa.test.ts` and `tests/phase5/e2e-security-a11y-check.test.ts` verified `verifyAuditChain` SHA-256 chain integrity end-to-end. |
| 17 | Dependency pinning, `npm audit`, no payment gateway packages | 2 / 5 | Phase 5 Verified (runtime 0 vulns) | All deps exact-pinned (`package.json` + `package-lock.json`); `dal-boundary.test.ts` confirmed zero gateway packages; `npm audit --omit=dev` = **0 vulnerabilities** (`AUDIT_EXIT=0`). |
| 18 | Body limits, Zod everywhere, field encryption, keyed hashes, `security.txt` | 2 / 3B / 5 | Phase 5 Verified | `crypto-and-ssrf.test.ts`, `sqlcipher-and-triggers.test.ts`, `member-flows-and-privacy.test.ts`, and `/.well-known/security.txt` + `robots.ts` + `sitemap.ts` all verified (`TEST_EXIT=0`, `BUILD_EXIT=0`). |
| 19 | Offsite-payment guard crawl (fields, UPI/bank/IFSC, QR decode, gateway scripts) | 3A / 3B / 5 | Phase 5 Verified (Static Crawl & QR Engine) | `matching-and-offsite-guard.test.ts`, `public-forms-and-offsite-crawl.test.ts`, and `e2e-security-a11y-check.test.ts` verified `scanHtmlForOffsitePaymentViolations` + `jsqr` QR detector + zero payment violations across every `.tsx` file outside `/desk`. Live Playwright walkthrough scheduled in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md). |
