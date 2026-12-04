# Lifepartner24: System Architecture (`ARCHITECTURE.md`)

| Field | Value |
|---|---|
| Status | Phase 2 baseline |
| Last updated | 2026-12-04 |
| Related | [TRD.md](TRD.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [SECURITY.md](SECURITY.md), [DECISIONS.md](DECISIONS.md) |

---

## 1. Deployment Topology

Lifepartner24 runs on a **single Windows desktop** located at the Hyderabad office, with **zero inbound router ports** opened on the local network:

```text
Internet
  │
  ├──▶ lifepartner24.com (WAF + Turnstile) ──┐
  │                                          ▼
  └──▶ desk.lifepartner24.com (WAF + Access OTP) ──▶ Cloudflare Tunnel (outbound cloudflared)
                                                            │
                                                            ▼
                                                127.0.0.1:3000 (Next.js App, single instance)
                                                + Background Worker (single process)
                                                            │
                                        ┌───────────────────┴───────────────────┐
                                        ▼                                       ▼
                            SQLite + SQLCipher (WAL)                Encrypted File Store
                            (outside web root)                      (outside web root)
```

---

## 2. Host-Based Route Isolation

Both `lifepartner24.com` (`www`) and `desk.lifepartner24.com` (`desk`) terminate at the same local Next.js server through `cloudflared`. `src/proxy.ts` (Next.js request proxy/middleware) inspects the verified `Host` header:

- **`www` host (`lifepartner24.com`, `www.lifepartner24.com`):**
  - Serves `/(public)`, `/login`, `/(member)/account/*`, `/api/auth/*`, `/api/uploads/*`, `/api/files/*`, `/api/forms/*`, `/api/webhooks/*`.
  - Any request to `/desk/*` or `/api/desk/*` returns **404** (never 401/403, avoiding route enumeration).
- **`desk` host (`desk.lifepartner24.com`):**
  - Requires valid `Cf-Access-Jwt-Assertion` verified against Cloudflare Access JWKS & audience (in production; local dev uses an explicit non-prod env harness documented in `SECURITY.md`).
  - Serves `/desk/*` and `/api/desk/*`.
  - Any request to member routes or public marketing routes returns **404**. Member cookies (`__Host-lp_sid`) are ignored/refused on the `desk` host.

---

## 3. Layered Application Boundaries

```text
HTTP Request (Browser)
  │
  ▼
[1] Request Proxy (host isolation, nonce CSP, security headers, origin/body guard)
  │
  ▼
[2] Route Handler / Server Action (Zod input validation, CSRF + Origin check, rate limiter)
  │
  ▼
[3] Auth Layer (getMemberPrincipal / getStaffPrincipal — opaque session SHA-256 lookup)
  │
  ▼
[4] Domain Services & State Machine (pure TypeScript rules, T01-T36, scoring, ledger rules)
  │
  ▼
[5] Mandatory Data-Access Layer — src/server/dal/** (Principal first arg, permission matrix, ownership scoping, audit writer)
  │   ▲ ESLint no-restricted-imports + Vitest AST architecture test block bypassing [5]
  ▼
[6] DB & Crypto Driver — src/server/db/** (SQLCipher via better-sqlite3-multiple-ciphers + Drizzle ORM)
```

---

## 4. Key Hierarchy & Encryption Boundaries

- **Master secrets (loaded from environment / Windows DPAPI secret file at startup, validated by Zod):**
  - `DB_KEY` — opens SQLCipher encrypted `.db` file (`cipher='sqlcipher'`, `legacy=4`).
  - `FIELD_KEYS` — versioned 32-byte keys (`v1:...`) for AES-256-GCM field encryption (`keyId(1B) || nonce(12B) || ciphertext || tag(16B)`), with AAD = `${table}.${column}.${rowId}`.
  - `FILE_KEK` — wraps per-file 256-bit DEKs stored alongside encrypted blobs outside the web root.
  - `HMAC_PEPPER` — keyed HMAC-SHA256 for deterministic `phone_hash`, `email_hash`, `ip_hash`, and `dup_key_hash`.
  - `OTP_HMAC_KEY` — keyed HMAC-SHA256 for OTP verification codes (`challengeId || code`).
  - `URL_SIGNING_KEY` — signs short-lived (60 s) session-bound file access URLs.
  - `BACKUP_KEY` — encrypts local & off-machine backup archives independently of `DB_KEY`.

---

## 5. Single-Writer Process Model

SQLite WAL mode supports unlimited concurrent readers and **one writer at a time**.
- **Web Process:** Single Node.js process (`fork` mode, `instances: 1` — never cluster mode).
- **Worker Process:** Single background job runner (`src/server/jobs/worker.ts`) executing scheduled maintenance, notifications, SLA scans, backups, and `PRAGMA integrity_check` with `busy_timeout = 5000`.
