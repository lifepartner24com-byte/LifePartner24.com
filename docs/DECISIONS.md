# Lifepartner24: Architecture Decision Records (ADRs)

| Field | Value |
|---|---|
| Status | Phase 2 ADRs documented (`ADR-004` pending Windows SQLCipher build proof) |
| Last updated | 2026-12-04 |
| Related | [TRD.md](TRD.md), [PRD.md](PRD.md), [OPEN_ITEMS.md](OPEN_ITEMS.md), [SECURITY.md](SECURITY.md) |

---

### ADR-001: Staff Edge Authentication via Cloudflare Access (One-Time PIN by Staff Email)

- **Status:** Approved
- **Context:** `desk.lifepartner24.com` exposes sensitive biodata, consent logs, and financial records on a desktop host.
- **Decision:** Protect `desk.lifepartner24.com` with **Cloudflare Access using One-Time PIN (OTP) by allowlisted staff email**, verified in-app via `Cf-Access-Jwt-Assertion` (team JWKS + audience check), followed by username + Argon2id password + mandatory TOTP.
- **Alternatives:** Paid Google Workspace / Okta SSO; app-only login without edge protection.
- **Consequences:** Zero extra SaaS cost up to 50 Access users (`OI-25`); requires maintaining the staff email allowlist in Cloudflare Access.

### ADR-002: Content Security Policy — Option A (Nonce-Based CSP Everywhere)

- **Status:** Approved (`OI-44` resolved)
- **Context:** Strict XSS defense bans `'unsafe-inline'`. Per-request nonces prevent static HTML caching.
- **Decision:** Use **Option A: nonce-based CSP everywhere** (`script-src 'nonce-<random>' 'strict-dynamic'`, `frame-ancestors 'none'`, `challenges.cloudflare.com` only).
- **Consequences:** All public routes render dynamically instead of SSG/ISR (`/`, `/how-it-works`, `/about`, `/plans`, `/event-management`, `/faq`, `/success-stories`, `/contact`, `/thank-you`, `/legal/*`), alongside `/login`, `/account/*`, and `/desk/*`. Option B (hash/SRI for public pages) stays as documented fallback if mobile Lighthouse Performance `< 90`.

### ADR-003: Configurable Daily SMS Budget via Environment Variable with Conservative Default

- **Status:** Approved
- **Context:** Passwordless mobile OTP (`FR-020`) creates SMS-pumping cost risk.
- **Decision:** Enforce a daily SMS circuit breaker via `SMS_DAILY_BUDGET` environment variable with a conservative default (`200` messages/day until owner confirms `OI-33`). Admin alert at 80%; OTP sending halts with generic error at 100%.

### ADR-004: Local SQLite + SQLCipher (`better-sqlite3-multiple-ciphers`) + Drizzle ORM

- **Status:** Accepted (verified on Windows 11 Node `v22.16.0`: `better-sqlite3-multiple-ciphers@13.2.0` / `SQLite 3.54.1` passed WAL, `sqlcipher`, `FTS5 contentless_delete=1`, triggers, and wrong-key rejection)
- **Context:** Hard constraint requires all data to reside on the client's Windows desktop with encryption at rest, FTS5 search, strict ACID guarantees, and zero cloud database services.
- **Decision:** Use SQLite 3 in WAL mode encrypted with SQLCipher via `better-sqlite3-multiple-ciphers`, managed with Drizzle ORM and versioned SQL migrations (`drizzle-kit generate`, applied at startup via keyed `migrate()`).
- **Alternatives Considered:**
  1. **Local PostgreSQL:** Native RLS and multi-writer concurrency, but heavier Windows service operations, pgcrypto/TDE setup complexity for a non-technical operator, and less portable single-file backup/restore.
  2. **DuckDB:** Columnar OLAP engine unsuitable for high-frequency transactional OLTP state transitions, row locks, and unique constraints.
- **Consequences:** Single writer only (`ARCHITECTURE.md §5`); no engine-level RLS (`SECURITY.md §1.2`), mitigated by mandatory DAL + lint + architecture test; plain `better-sqlite3` cannot open SQLCipher files.

### ADR-005: Mandatory Principal-Scoped DAL as RLS Substitute

- **Status:** Accepted
- **Decision:** Route handlers, server actions, components, and jobs never import `@/server/db` or `better-sqlite3-multiple-ciphers`. Every query/mutation passes through `src/server/dal/**` taking `Principal` as its first argument, enforced by ESLint `no-restricted-imports` and a Vitest AST architecture test.
- **Alternatives:** Ad-hoc auth checks inside route handlers (prone to BOLA/IDOR omissions).

### ADR-006: Random 128-Bit Base32 TEXT IDs & Consecutive Fiscal Document Sequences

- **Status:** Accepted
- **Decision:** All entity PKs use 128-bit random base32 TEXT IDs (26 chars); case references use random Crockford base32 (`LP-XXXX-XX`). Only receipts, invoices, and credit notes use gapless consecutive numbers per financial year from `doc_sequences` inside the ledger transaction (statutory requirement).

### ADR-007: Plaintext `birth_ym` Alongside AES-256-GCM Encrypted DOB

- **Status:** Accepted
- **Decision:** Store full DOB in AES-256-GCM `dob_enc` while storing `birth_ym` (`YYYYMM` integer) in plaintext inside the SQLCipher-encrypted DB for indexed matching range filters; exact day-level age is verified in memory on boundary months.

### ADR-008: App-Level File Envelope Encryption + OS Volume Encryption

- **Status:** Accepted
- **Decision:** Every uploaded photo/document gets a random 256-bit DEK (`AES-256-GCM`) wrapped by `FILE_KEK` and is stored outside the web root on a BitLocker/VeraCrypt volume (`OI-24`), preventing raw disk exposure or casual file copying.

### ADR-009: PDF Content Disarm & Reconstruction (CDR) by Rasterization

- **Status:** Accepted (Phase 3A)
- **Decision:** After AV scanning (`AvScanner`), uploaded biodata/horoscope PDFs are rasterized page-by-page to WebP images and the original PDF is discarded, eliminating active PDF JavaScript/exploit payloads.

### ADR-010: Two-Level State Model (Case Machine + Introduction Sub-Machine)

- **Status:** Accepted
- **Decision:** Model overall lifecycle on `cases` (`T01`–`T36`) and pair-specific progress on `introductions` (`pair_key = min:max`), preventing multiple simultaneous introductions per pair and keeping B's case uncluttered when A shows interest.

### ADR-011: `PaymentProvider` Interface with `ManualOffsiteLedger` Only

- **Status:** Accepted
- **Decision:** Define `PaymentProvider` with a single implementation (`ManualOffsiteLedger`) and zero payment gateway packages in `package.json`. Adding an online gateway (e.g., Razorpay) later behind this interface would require PCI DSS SAQ-A scoping, webhook signature & idempotency verification, settlement reconciliation, and relaxing the offsite-payment crawl guard on checkout routes only. **None of this is implemented.**

### ADR-012: Single App Instance + Single Worker Process

- **Status:** Accepted
- **Decision:** Run Next.js in single-instance `fork` mode plus one background worker process (never cluster mode) to match SQLite WAL's single-writer model and eliminate `SQLITE_BUSY` contention.

### ADR-013: First-Party Cookieless Analytics Gated Behind Consent

- **Status:** Accepted (Phase 4, `OI-21`)
- **Decision:** Implement a first-party cookieless page counter blocked until explicit analytics cookie consent (`Reject` equal in prominence to `Accept`).
