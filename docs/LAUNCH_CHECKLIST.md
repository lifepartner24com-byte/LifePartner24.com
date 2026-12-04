# Lifepartner24: Pre-Launch Checklist (`LAUNCH_CHECKLIST.md`)

| Field | Value |
|---|---|
| Status | Phase 5 Engineering Complete |
| Last updated | 2026-12-04 |
| Open Items Reference | [OPEN_ITEMS.md](OPEN_ITEMS.md) |

---

## 1. Engineering Verification — Complete (`EXIT=0`)

- [x] `npm run typecheck` (`tsc --noEmit`) — `0` errors
- [x] `npm run lint` (`eslint .` + DAL boundary `no-restricted-imports`) — `0` errors / `0` warnings
- [x] `npm test` (`vitest run`) — `15 / 15` test files, `34 / 34` tests passing (Security, Auth/MFA, SQLCipher + Triggers + Backup/Restore, P01–P45 AuthZ, Upload CDR/EXIF/AV, 2-Person Ledger, Matching <=4 queries, Member Privacy/DPDP, E2E Matched close + audit hash-chain, Query Plan + Static A11y + Offsite-Payment guard)
- [x] `npx tsx scripts/benchmark-100k.ts` — `100,000` encrypted SQLCipher records seeded & queried with zero unindexed table scans (`BENCH_EXIT=0`)
- [x] `npm audit --omit=dev` — `0` vulnerabilities in runtime dependencies
- [x] `npm run build` (`next build` 16.5.0 Turbopack) — `37` routes built cleanly (`BUILD_EXIT=0`)

---

## 2. Owner, Legal & Hosting Prerequisites Required Before Public Launch

These items are intentionally gated and documented in [OPEN_ITEMS.md](OPEN_ITEMS.md) so zero invented business/legal claims ship automatically:

- [ ] **Owner Legal & Business Identity (`OI-04`, `OI-05`, `OI-06`, `OI-07`):** Supply exact legal entity name (replace `[legal business name — TODO(OI-04)]` in footer/fraud notice), official domain email mailbox (`@lifepartner24.com`), GSTIN + invoice format with CA, and named Grievance Officer details.
- [ ] **Legal Counsel Sign-Off (`OI-23`, `OI-17`, `OI-18`, `OI-30`):** Qualified Indian lawyer reviews all 5 draft `/legal/*` pages (`/legal/privacy`, `/legal/terms`, `/legal/refunds`, `/legal/cookies`, `/legal/grievance`), DPDP retention periods, refund eligibility wording, and guardian-consent flow (`lawyer_review_required`).
- [ ] **Owner Content Decisions (`OI-01`, `OI-02`, `OI-13`, `OI-19`, `OI-20`–`OI-22`):** Populate `/desk/admin` only with owner-approved membership plans (`isPublic`), Event Management event categories, About/FAQ copy, written-consent success stories (`consentEvidenceRef`), and final community/caste/city lookup list review.
- [ ] **Desktop Production Secrets & Environment (`.env`):** Set unique 256-bit `DB_KEY`, `FIELD_KEYS`, `FILE_KEK`, `HMAC_PEPPER`, `OTP_HMAC_KEY`, `URL_SIGNING_KEY`, `BACKUP_KEY`, real Cloudflare `TURNSTILE_SITE_KEY`/`SECRET_KEY`, DLT-approved SMS provider credentials (`SMS_PROVIDER`), and Cloudflare Access team/audience for `desk.lifepartner24.com`.
- [ ] **Desktop Host Hardening & Backup Verification (`DEPLOYMENT_AND_BACKUP.md`, `OI-24`, `OI-26`):** Configure full-disk encryption (BitLocker on Windows Pro or encrypted VeraCrypt container on Windows 11 Home), start Windows service bound strictly to `127.0.0.1` behind Cloudflare Tunnel, run first-run `/desk/setup`, enroll hardware/TOTP MFA, and verify hourly + off-machine encrypted backup restore drill on target hardware.
- [ ] **Live Browser & Screen-Reader Smoke Check:** Run a live desktop/mobile browser walkthrough + `axe` DevTools scan against running `www` and `desk` instances on localhost/staging before flipping DNS live.
