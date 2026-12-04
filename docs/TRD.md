# Lifepartner24: Technical Requirements Document (TRD)

| Field | Value |
|---|---|
| Status | Phase 1 draft, waiting for operator approval |
| Last updated | 2026-12-03 |
| Related | [PRD.md](PRD.md), [APP_FLOW.md](APP_FLOW.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [OPEN_ITEMS.md](OPEN_ITEMS.md) |

This document says **what** must be built technically and the constraints it must satisfy. Each library choice gets a full justification in TECH_STACK.md, and each decision becomes an ADR in DECISIONS.md, both written in Phase 2. Library versions are pinned in Phase 2 to the latest stable releases available at that time.

---

## 1. Hard constraints

1. **All data lives on the client's desktop**: a SQLite database file, photo and document files, and backups. No cloud database or hosted BaaS.
2. **The site is reachable publicly** through Cloudflare Tunnel (preferred) with no inbound router ports. The app listens on `127.0.0.1` only.
3. **No payment processing of any kind.** There is a `PaymentProvider` interface with exactly one implementation, `ManualOffsiteLedger`, and no gateway packages.
4. **SQLite has no row-level security**, so a mandatory data-access layer (DAL) enforces ownership and role scoping (§5).
5. **Single writer.** SQLite in WAL mode allows one writer at a time. The design assumes a single app process plus one worker process.

---

## 2. System overview

```mermaid
flowchart LR
  subgraph Internet
    U["Member / Visitor browser"]
    S["Staff browser"]
  end
  subgraph Cloudflare
    WAF["WAF + Bot mgmt + Turnstile"]
    ACC["Cloudflare Access (staff host only)"]
    T["Tunnel edge"]
  end
  subgraph Desktop["Client desktop (encrypted volume)"]
    CFD["cloudflared (outbound only)"]
    APP["Next.js app (Node, 127.0.0.1)"]
    WRK["Worker process (jobs)"]
    DB[("SQLite + SQLCipher (WAL)")]
    FS[("Private file store: photos, docs")]
    BK[("Backup drive")]
  end
  OFF[("Off-machine encrypted backup")]
  SMS["SMS provider (DLT)"]
  MAIL["Email provider (domain)"]

  U --> WAF --> T
  S --> WAF --> ACC --> T
  T <--> CFD --> APP
  APP --> DB
  APP --> FS
  WRK --> DB
  WRK --> FS
  WRK --> BK
  WRK --> OFF
  WRK --> SMS
  WRK --> MAIL
  APP --> SMS
```

- **Hosts**: `lifepartner24.com` / `www` (public and member) and `desk.lifepartner24.com` (staff). Both route through the same tunnel to the same Next.js process. Host-based routing in the app decides which route tree may be served. Staff routes return 404 on the public host, and member routes return 404 on the staff host.
- **Processes**: `app` (Next.js server) and `worker` (jobs: notification dispatch, SLA alerts, expiry, retention previews, backups, integrity checks, WAL checkpoints, cleanup). Both run under a process supervisor as Windows services (Phase 2 decides between WinSW/NSSM and PM2 with a Windows service wrapper). The app runs **in fork mode with one instance**, never in cluster mode.

---

## 3. Application structure (planned)

```text
/src
  /app
    /(public)          # marketing pages, legal pages, contact, events
    /(member)/account  # member area (dynamic, noindex)
    /desk              # staff area, served only on the staff host (noindex)
    /api               # route handlers (uploads, file serving, webhooks)
  /server
    /db                # connection, Drizzle schema, migrations. Importable ONLY from /server/dal
    /dal               # mandatory data-access layer (principal-scoped functions)
    /domain            # case state machine, matching, consent rules, ledger rules (pure, unit-tested)
    /auth              # member OTP, staff password + TOTP, sessions, CSRF, principals
    /services          # sms, email, av-scan, image, pdf-cdr, storage, crypto, turnstile, rate-limit
    /payments          # PaymentProvider interface + ManualOffsiteLedger
    /jobs              # worker entrypoints
    /security          # headers/CSP, logging redaction, audit writer
  /components          # UI (shadcn/ui primitives, design-system components)
  /lib                 # shared isomorphic utils, Zod schemas
/scripts               # backup, restore, integrity check, seed-fake (never shipped), first-run admin
/tests                 # unit, integration, e2e, security, perf
/docs
```

### 3.1 Request flow (member action example)

```mermaid
sequenceDiagram
  participant B as Browser
  participant CF as Cloudflare (WAF/Tunnel)
  participant P as Next proxy/middleware
  participant H as Route handler / Server action
  participant A as Auth
  participant D as DAL
  participant DB as SQLite

  B->>CF: HTTPS request (cookie __Host-lp_sid, x-csrf-token)
  CF->>P: via cloudflared, CF-Connecting-IP
  P->>P: host routing, CSP nonce, security headers, body-size limit
  P->>H: forward
  H->>H: Zod-validate input
  H->>A: getPrincipal(cookie) + CSRF/origin check
  A->>D: sessions.lookup(tokenHash)
  D->>DB: SELECT ... WHERE token_hash = ?
  A-->>H: Principal {kind: member, accountId}
  H->>D: profiles.updateStage1(principal, profileId, data)
  D->>DB: UPDATE ... WHERE id = ? AND account_id = ?
  D-->>H: result / NotFound (never reveals other owners)
  H-->>B: typed response (no stack traces)
```

---

## 4. Data storage

| Concern | Decision (ADR in Phase 2) |
|---|---|
| Engine | SQLite 3 in WAL mode, `synchronous=NORMAL`, `foreign_keys=ON`, `busy_timeout=5000`, `journal_size_limit`, scheduled `wal_checkpoint(TRUNCATE)` |
| Driver | `better-sqlite3-multiple-ciphers` (an API-compatible fork of better-sqlite3 that bundles SQLite3MultipleCiphers, so SQLCipher-compatible encryption works). Plain `better-sqlite3` cannot open SQLCipher files. Phase 2 must confirm the bundled build includes FTS5. |
| ORM | Drizzle ORM (better-sqlite3 driver). `drizzle-kit generate` creates versioned SQL migrations from the schema without opening the DB. Migrations are **applied** by the app's own keyed connection through `migrate()`, because drizzle-kit cannot pass the SQLCipher key. |
| Encryption at rest | DB: SQLCipher (AES-256). Files: app-level AES-256-GCM envelope encryption per file **and** an OS-encrypted volume (BitLocker; needs Windows Pro/Enterprise, OI-24). |
| Field-level encryption | AES-256-GCM with key ID and versioning for: phone numbers (account, alternate, family contact, enquiries), DOB, income, horoscope details (time/place of birth, nakshatra, rashi, dosham), address, free-text call/consent notes. |
| Lookups on encrypted data | Phone: `HMAC-SHA256(pepper, E.164)` stored as `phone_hash` (unique index). DOB: the plaintext `birth_ym` (YYYYMM integer) is stored for range filters and indexes; the exact age is checked after decrypting the small candidate set. Duplicates: `dup_key_hash = HMAC(pepper, normalized_name + dob)`. |
| Text search | FTS5 external-content table over `profile.subject_name` and `case.ref_code` for staff search only. MATCH input is sanitised by tokenising and quoting each term; FTS operators from users are never passed through. FTS tokens sit inside the SQLCipher-encrypted file. |
| IDs | 128-bit random IDs (base32, 26 characters) as TEXT primary keys. No sequential IDs are exposed. Human case reference: random `LP-XXXX-XX` (Crockford base32, unique index). **Exception:** receipt, invoice and credit-note numbers must be consecutive per financial year by law and come from a `doc_sequence` table inside the same transaction. |
| Files | `D:\Lifepartner24\data\files\{2-char shard}\{random id}.bin` (example path), outside the web root, ACL restricted to the service account. Original filenames are never used. |
| Alternatives considered | Local PostgreSQL (real RLS, concurrent writers, more operations work, needs a service plus pgcrypto/TDE choices); DuckDB (analytics engine, a poor fit for OLTP writes). Full comparison in DECISIONS.md. |

### 4.1 Keys and secrets

| Key | Purpose | Storage |
|---|---|---|
| `DB_KEY` | SQLCipher key | Windows Credential Manager / DPAPI-protected secret file outside the repo, loaded at service start |
| `FIELD_KEYS` (versioned) | AES-GCM field encryption | Same |
| `FILE_KEK` | Wraps per-file data keys | Same |
| `HMAC_PEPPER` | Phone and duplicate keyed hashes | Same; **cannot be rotated without re-hashing** (documented) |
| `OTP_HMAC_KEY` | Hashing OTP codes at rest | Same |
| `URL_SIGNING_KEY` | Short-lived signed file URLs | Same |
| `BACKUP_KEY` | Backup archive encryption (separate from `DB_KEY`) | Same, **plus an offline paper/USB escrow copy held by the owner** |
| Provider secrets | SMS, email, Turnstile secret, Cloudflare Access audience, optional OpenAI | Same |

A Zod-validated config loader refuses to start if any required secret is missing or too weak. Only `.env.example` (variable names, no values) is committed. A secret-scanning step (gitleaks or similar) runs in CI and as a pre-commit hook.

---

## 5. Mandatory data-access layer (replaces row-level security)

**Contract**

```ts
type Principal =
  | { kind: "member"; accountId: string; sessionId: string }
  | { kind: "staff"; staffId: string; roles: Role[]; sessionId: string; mfa: true }
  | { kind: "system"; job: JobName };

// Every exported DAL function has the principal as its first argument.
profiles.getForOwner(principal, profileId)      // WHERE id=? AND account_id=principal.accountId
cases.listDeskQueue(principal, cursor, filters) // permission P01, masked projection
```

**Rules**

1. Route handlers, server actions, server components and jobs **never** import `@/server/db`. They call DAL functions only.
2. Every DAL function: (a) checks the permission matrix (PRD §5) for staff principals; (b) adds ownership predicates for members and assignment predicates for staff roles marked **A**; (c) returns the **same NotFound** error for "doesn't exist" and "not yours", which prevents IDOR enumeration; (d) chooses the column projection for the role, so masked or limited fields are never selected; (e) writes audit events for sensitive reads and every write.
3. **Enforcement in the build**:
   - ESLint `no-restricted-imports`: `@/server/db/**` is importable only from `src/server/dal/**`, `src/server/db/**` and `scripts/**`.
   - A Vitest architecture test walks the import graph (dependency-cruiser or ts-morph) and fails if any file outside the allowlist imports the db module or `better-sqlite3-multiple-ciphers`.
   - A Vitest test asserts that every exported DAL function's first parameter is typed `Principal`.
4. Composite DB constraints back up the DAL wherever possible: CHECK constraints, partial unique indexes, triggers that block UPDATE/DELETE on append-only tables, and triggers that block DELETE on `payment_ledger_entries`/`refunds`/`invoices` and lock `amount_paise`, `transaction_ref`, `received_on`, and `recorded_by` after verification.

---

## 6. Security design (summary; SECURITY.md in Phase 2 adds STRIDE and evidence)

| Area | Design |
|---|---|
| Transport | Cloudflare TLS at the edge, then the tunnel to the origin over cloudflared's outbound connection. HSTS (preload after confirmation). The origin binds to 127.0.0.1. |
| Client IP | Trust `CF-Connecting-IP` only because the origin is unreachable except through cloudflared on loopback. IPs are stored as keyed hashes. |
| Headers | Strict CSP with per-request nonce and `strict-dynamic`; `frame-ancestors 'none'`; `X-Content-Type-Options: nosniff`; `Referrer-Policy: strict-origin-when-cross-origin`; restrictive `Permissions-Policy`; `Cross-Origin-Opener-Policy: same-origin`; `Cross-Origin-Resource-Policy: same-origin` on files. The CSP allows only `challenges.cloudflare.com` for Turnstile. Cloudflare features that inject scripts (Rocket Loader, Email Obfuscation, auto Web Analytics) are **disabled**. |
| CSP vs static pages | **Approved (Option A, OI-44 resolved):** nonce-based CSP (`strict-dynamic`) on every page, so public pages render dynamically instead of SSG/ISR caching (`/`, `/how-it-works`, `/about`, `/plans`, `/event-management`, `/faq`, `/success-stories`, `/contact`, `/thank-you`, `/legal/*`). Fallback to Option B (hash/SRI-based CSP for static public pages) only if mobile Lighthouse Performance drops below 90. |
| Member auth | Phone OTP (§7). |
| Staff auth | Cloudflare Access (**one-time PIN by staff email**; JWT `Cf-Access-Jwt-Assertion` verified in the app against the team JWKS and audience, as defence in depth), then username + password (Argon2id, m=64 MiB, t=3, p=1, tuned in Phase 2), breached-password check (HIBP k-anonymity range API through an allowlisted outbound fetch, with an offline top-100k list as fallback), lockout with exponential backoff, then mandatory TOTP (RFC 6238, ±1 step, replay-protected by storing the last used step) plus 10 single-use recovery codes (Argon2id-hashed). |
| Sessions | Opaque 256-bit random token; only its SHA-256 is stored. Cookies: `__Host-lp_sid` (member, public host) and `__Host-lp_staff` (staff host), both `HttpOnly; Secure; SameSite=Lax; Path=/`. Staff use `SameSite=Strict`. Rotation on login, MFA step-up and role change. Member: 30-day absolute, 7-day idle. Staff: 10-hour absolute, 30-minute idle. Never stored in localStorage or sessionStorage. No JWTs are issued by the app. |
| CSRF | SameSite cookies **plus** a per-session synchronizer token (header `x-csrf-token` for fetch, hidden field for forms) **plus** an Origin/Host allowlist check on every non-GET request, including server actions (on top of Next's built-in origin check). |
| Authorization | Deny by default; DAL enforcement (§5); negative tests for every permission row and for cross-member access. |
| Rate limiting | Per-IP and per-account/phone with 429 + `Retry-After`. Durable counters in SQLite for OTP, login, intake submit, uploads and forms; in-memory token bucket for general per-IP limits. Cloudflare rate-limit rules in front. |
| Input | Zod on every endpoint and action; body-size limits (JSON 64 KB, uploads per §8); allowlisted enums for every lookup. |
| Output | React escaping by default. Any rich text (admin-edited Markdown) is rendered with a safe Markdown renderer and DOMPurify (server-side), with no raw HTML. |
| SSRF | One outbound fetch helper with a host allowlist (SMS, email, HIBP, Cloudflare JWKS, optional OpenAI). It resolves DNS and blocks private, loopback, link-local and CGNAT ranges, and re-validates every redirect hop (max 3). |
| Webhooks | Delivery receipts: provider signature verified with `timingSafeEqual`; timestamp window of 5 minutes; `webhook_event.event_id` unique to block replays. |
| CORS | No cross-origin API. Explicit allowlist (own origins only). Never a wildcard with credentials. |
| Errors | Generic error pages; production source maps disabled; no debug endpoints; request ID shown to the user for support. |
| Logging | pino JSON logs; redaction paths for passwords, OTPs, tokens, cookies, phone, email, names, profile fields and file URLs; daily rotation. The security audit log (DB, append-only, hash-chained) is separate. |
| Dependencies | Exact pinning, lockfile committed, `npm audit` plus OSV-Scanner, Renovate, license inventory (LICENSES.md), and a CI check that fails if any payment-gateway package appears in the dependency tree. |
| Offsite-payment guard | Playwright crawl of every public and member page (seeded test data). Fails on: payment-related form fields (`card`, `cvv`, `expiry`, `upi`, `vpa`, `ifsc`, `account number`), UPI handle patterns (`[\w.-]{2,}@(?!\S*\.)[a-z]{2,}` plus known PSP handles, so normal emails like `x@gmail.com` don't match), `upi://` links, IFSC pattern `[A-Z]{4}0[A-Z0-9]{6}`, "account no/a/c no" followed by digits, gateway script hosts (Razorpay, Stripe, PayU, Paytm, Cashfree, PhonePe, CCAvenue, Instamojo, PayPal and others), and **QR codes found by decoding every rendered image and canvas** with a QR decoder. |

---

## 7. Member OTP flow (technical)

1. `POST /api/auth/otp/send` {phone, turnstileToken}: Zod-validate the +91 mobile; verify Turnstile server-side; check limits (per phone 5/h and 10/day, per IP 10/h, global daily budget); create `otp_challenge` with `code_hash = HMAC(OTP_HMAC_KEY, challengeId‖code)`, `expires_at = now + 5 min`; queue the SMS; respond **identically** whether or not the account exists.
2. `POST /api/auth/otp/verify` {challengeId, code}: constant-time compare; attempts++ (max 5, then the challenge is burned); on success create the account if needed (`phone_hash` unique), rotate/create the session, set the cookie, audit `member.login`.
3. Abuse controls: block non-+91 numbers, block numbers on the internal blocklist, configure the daily SMS budget via an environment variable (`SMS_DAILY_BUDGET`) with a conservative default, alert the admin when the daily SMS budget hits 80%, and open the circuit breaker (sending disabled, generic error) at 100%.

---

## 8. Upload pipeline

```mermaid
flowchart TD
  A["Client: XHR multipart with progress bar"] --> B["Route handler: auth, CSRF, rate limit, case in Stage2Open, declaration checked"]
  B --> C["Stream to quarantine temp file with byte cap"]
  C --> D{"Magic-byte allowlist"}
  D -- "JPEG/PNG/WebP/HEIC" --> E["sharp: auto-orient, check dimensions, strip ALL metadata incl. EXIF/GPS, re-encode WebP + AVIF variants, max 1600px"]
  D -- "PDF" --> F["AV scan hook"]
  F -- clean --> G["CDR: rasterize pages to images, drop original"]
  F -- infected/error --> X["Reject + audit + delete temp"]
  D -- other --> X
  E --> H["Compute sha256 + 64-bit perceptual hash, duplicate check"]
  G --> H
  H --> I["Encrypt with per-file DEK (AES-256-GCM), wrap with FILE_KEK, write random filename outside web root"]
  I --> J["DB row: moderation_status=pending"]
  J --> K["Staff moderation before any use"]
```

- **Limits** (proposals, OI-34): photos 2–6, each ≤ 10 MB input, ≥ 600 px short edge, ≤ 40 MP decode limit (decompression-bomb guard); PDFs ≤ 5 MB, ≤ 10 pages.
- **AV hook**: `AvScanner` interface. Default implementation is Microsoft Defender CLI (`MpCmdRun.exe -Scan -ScanType 3 -File <path> -DisableRemediation`); alternative is ClamAV `clamd`. Decided in Phase 3A.
- **PDF CDR**: rasterize each page to WebP and keep only the rasterized pages, so no active PDF content ever reaches staff browsers. Tool choice in Phase 3A (candidates: pdf.js + canvas (Apache-2.0), poppler `pdftoppm` (GPL, external binary), MuPDF (AGPL)); recorded in LICENSES.md.
- **Serving**: `GET /api/files/{id}?exp=…&sig=…`. The signature is `HMAC(URL_SIGNING_KEY, fileId‖principalSessionId‖variant‖exp)`, with a 60 s expiry, **bound to the viewer's session**: another user's request fails because their session ID differs. The handler re-checks DAL authorization, decrypts, and streams with `Cache-Control: private, no-store`, `Cross-Origin-Resource-Policy: same-origin`, `Content-Disposition: inline`, `X-Content-Type-Options: nosniff`, and requires `Sec-Fetch-Site: same-origin` (hotlink block).

---

## 9. Matching algorithm (deterministic, documented)

**Input**: the case for profile A (Active or later, not paused). **Candidate pool**: profiles B where:

**Hard filters** (SQL, served by `idx_profile_match`; see DATABASE_SCHEMA §5):

1. `B.is_matchable = 1` (case state in Active…MeetingScheduled, not paused, membership not expired, not deleted).
2. Opposite gender (A2; configurable).
3. B's `birth_ym` lies within A's age range (converted to a YYYYMM window) **and** A's lies within B's range (mutual).
4. Religion: B's religion is in A's accepted set when A marked religion strict, and the reverse.
5. Marital status: B's status is in A's accepted set (strict by default), and the reverse.
6. Any other preference that either side marked strict (caste/denomination, diet, location, height, education minimum).
7. Exclusions: same submitter account; an existing suggestion between A and B in either direction (any status); a confirmed duplicate flag; a profile already at the A4 cap.

**Soft score** (0–100; weights are proposals, stored as a versioned config, `algorithm_version` saved on each suggestion):

| Criterion | Weight | Scoring |
|---|---|---|
| Community (caste/sub-caste or denomination) | 20 | exact sub-caste 20, caste 16, accepted list 12, else 0 |
| Age closeness to preferred midpoint | 15 | linear decay over the range |
| Location (city > state) | 15 | same city 15, same state 9, accepted list 9 |
| Education | 12 | meets preferred minimum 12, one level below 6 |
| Occupation | 8 | in preferred set 8 |
| Height | 8 | inside preferred range 8, within 5 cm 4 |
| Diet | 8 | compatible 8 |
| Mother tongue | 7 | same 7, languages-known overlap 4 |
| Smoking/drinking | 7 | compatible with stated preference 7 |

- **Mutual score** = `round((score(A→B) + score(B→A)) / 2)`. Manglik/dosham compatibility is shown as information and is not scored unless the owner decides otherwise (OI-45).
- **Tie-break** (deterministic): higher mutual score, then earlier `activated_at`, then lexicographic `profile.id`.
- **Execution**: one SQL query applies the hard filters and returns up to 2,000 candidate rows, selecting only the columns needed for scoring. The age filter uses the plaintext `birth_ym`, so only candidates in the two boundary months need their DOB decrypted (in memory, no extra query) to confirm the exact age. Scoring runs in memory in TypeScript as a pure function, unit-tested with fixtures, and the top 50 are returned. **Query budget: ≤ 4 queries** (principal, A's profile + preferences, candidates, existing-suggestion exclusion set), whatever the page size.
- **Staff approval** is required before any suggestion becomes visible to the member (P26).

---

## 10. Payment architecture

```ts
interface PaymentProvider {
  readonly kind: "manual_offsite_ledger";
  recordReceipt(principal: StaffPrincipal, input: RecordReceiptInput): Promise<LedgerEntry>;
  verifyReceipt(principal: StaffPrincipal, entryId: string): Promise<LedgerEntry>; // verifier ≠ recorder
  voidReceipt(principal: StaffPrincipal, entryId: string, reason: string): Promise<LedgerEntry>;
  recordRefund(principal: StaffPrincipal, input: RecordRefundInput): Promise<Refund>;
  verifyRefund(principal: StaffPrincipal, refundId: string): Promise<Refund>;
  hasVerifiedPayment(principal: Principal, caseId: string): Promise<boolean>;
}
// Exactly one implementation: ManualOffsiteLedger.
```

`ManualOffsiteLedger` enforces: (1) Zod validation + SQLite `CHECK` constraints on `transaction_ref`, `notes`, `void_reason`, `amount_override_reason` (and `refunds.reason`) to reject text resembling a UPI ID, bank account number, or card number, paired with an inline UI warning next to each field; and (2) DB triggers blocking `DELETE` on `payment_ledger_entries`, `refunds`, and `invoices`, and locking `amount_paise`, `transaction_ref`, `received_on`, and `recorded_by` after verification.

DECISIONS.md (Phase 2) will record that an online gateway could be added later behind this interface, and what that would require: PCI DSS SAQ-A scope (hosted checkout only), webhook signature verification and idempotency, reconciliation against settlement reports, refund APIs, and the removal of the offsite-payment guard's gateway-host rule for specific pages only. **None of this is built now.**

---

## 11. Caching

| Data | Strategy |
|---|---|
| Lookup lists, plan definitions, settings, published FAQ/pages | In-process LRU with TTL (10 min) **and** explicit invalidation when an admin edits (the DAL write calls `cache.invalidate(tag)`; the worker process receives invalidation through a `cache_version` row it polls every 30 s). |
| Static public pages | See OI-44 (CSP decision). Assets are fingerprinted with `Cache-Control: public, max-age=31536000, immutable`. |
| Per-user or private data | **Never** in a shared cache. Only TanStack Query client cache in the user's own browser. Responses are `Cache-Control: private, no-store`. A test asserts the cache module rejects keys from private namespaces, and that member/staff responses carry `no-store`. |

---

## 12. Background jobs (worker)

| Job | Schedule | Notes |
|---|---|---|
| notification-dispatch | every 15 s | Queue-based, retries with backoff, respects opt-outs, writes delivery log |
| sla-scan | every 5 min | Overdue callbacks/reviews create `staff_alert` rows |
| after-hours-watch | on event | Created inline at staff login and full-profile view |
| membership-expiry | hourly | Runs transitions T34 |
| abandon-expiry | daily | T13/T35 timeouts and draft cleanup |
| retention-preview | daily | Writes a preview; **execute runs only by an admin action** |
| backup-hourly | hourly | Online backup to the second drive, then encrypt |
| backup-offsite | nightly | Encrypted archive to the off-machine target (OI-26) |
| integrity-check | daily 03:00 | `PRAGMA integrity_check` + `foreign_key_check`; alert on failure |
| wal-checkpoint | every 10 min | `wal_checkpoint(TRUNCATE)` during low traffic |
| cleanup | hourly | OTPs, expired sessions, temp uploads, expired signed exports |

Backups: use SQLite's online backup API to an encrypted destination, or `VACUUM INTO` (Phase 2 must verify how SQLite3MultipleCiphers handles encryption for each, so **a plaintext copy never touches disk**). The archive is then encrypted with `BACKUP_KEY` (age or AES-256-GCM stream) and checksummed. The restore script decrypts into a temp location, runs an integrity check, and swaps in. The restore drill is documented in DEPLOYMENT_AND_BACKUP.md.

---

## 13. Third-party services (owner to choose; OI-09/10/11)

| Need | Candidates | Data sent |
|---|---|---|
| SMS OTP + transactional | MSG91, Gupshup, Kaleyra, Twilio (all DLT-capable) | Phone number, template ID, variables (`otp`, `ref`) |
| Transactional email | Amazon SES (Mumbai), Zoho ZeptoMail, Postmark, Resend | Email address, template, variables |
| WhatsApp (optional) | Official WhatsApp Business Platform through a BSP | Phone, approved template |
| Bot protection | Cloudflare Turnstile | Turnstile token |
| Tunnel/WAF/Access | Cloudflare (free plan covers Tunnel and Access for up to 50 users; confirm plan, OI-25) | Proxied HTTP |
| AI bio helper (optional, off) | OpenAI | Only non-sensitive text, only with explicit per-use consent; token and spend caps |

---

## 14. Testing strategy (detail in TEST_PLAN.md, Phase 5)

- **Unit (Vitest)**: state machine (every allowed and every forbidden transition), guards, matching scoring, Zod schemas, crypto helpers, MATCH sanitiser, payment-pattern detectors.
- **Integration (Vitest + temp encrypted DB)**: DAL scoping, a negative test for every permission row, query-count budgets (a query-counter wrapper on the driver), cache privacy, audit-log writes.
- **E2E (Playwright)**: full lifecycle from OTP to meeting to Closed(Matched) with a stub SMS provider; offsite-payment crawl; link crawl; responsive no-horizontal-scroll at 320/375/768/1024/1440; axe.
- **Security**: SQL injection and FTS-injection payloads, XSS payloads in every text field, CSRF missing/foreign origin, IDOR across members, signed-URL reuse by another session, rate-limit 429 + Retry-After, upload polyglots/EXIF/oversize.
- **Performance**: 100k fake-profile seed (`scripts/seed-fake.ts`, refuses to run when `NODE_ENV=production` and is excluded from the build), EXPLAIN QUERY PLAN snapshots, p95 latency report, Lighthouse CI, bundle-size budget.

---

## 15. Proposed ADRs (to be written in DECISIONS.md, Phase 2)

1. SQLite + SQLCipher through better-sqlite3-multiple-ciphers + Drizzle (alternatives: local PostgreSQL, DuckDB).
2. DAL as the RLS substitute, enforced by lint and an architecture test.
3. Random TEXT IDs + random case references; consecutive document numbers only where law requires.
4. Plaintext `birth_ym` alongside encrypted DOB for indexing.
5. App-level file encryption in addition to BitLocker.
6. Separate staff subdomain with Cloudflare Access + app-verified Access JWT.
7. Nonce CSP versus static generation (OI-44).
8. PDF CDR by rasterization.
9. Two-level state model: case state machine + introduction sub-machine (APP_FLOW §4).
10. PaymentProvider interface with ManualOffsiteLedger only.
11. Single app instance + one worker; no cluster mode.
12. First-party cookieless analytics behind consent (OI-21).
