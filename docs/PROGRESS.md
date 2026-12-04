# Lifepartner24: Project Progress

Last updated: 2026-12-04
Current phase: **Phase 5 — Verification** (**COMPLETE**; ready for owner/legal content sign-off & desktop launch setup)

---

## Phase 1: Discovery — Done

- [x] Authored [PRD.md](PRD.md), [TRD.md](TRD.md), [APP_FLOW.md](APP_FLOW.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [OPEN_ITEMS.md](OPEN_ITEMS.md), and `phase1_discovery_report.md`.
- [x] Applied all approved doc updates (`notes`/`void_reason`/`amount_override_reason` normalizer + CHECKs, financial `BEFORE DELETE` & two-person void triggers, `P06`/`P07` least-privilege updates, `called_different_number` same-number desk-lead flagging, self-declared ages, `DECISIONS.md` ADRs).

---

## Phase 2: Foundation — Done

- [x] Verified Node `v22.16.0`, Git `2.50.1.windows.1`, npm `10.9.2`, SQLCipher (`better-sqlite3-multiple-ciphers@13.2.0`, `SQLite 3.54.1`), traced logo SVGs + favicon, Phase 2 docs (`DESIGN.md`, `UIUX.md`, `ARCHITECTURE.md`, `TECH_STACK.md`, `DEPLOYMENT_AND_BACKUP.md`, `LICENSES.md`, `DECISIONS.md`, `SECURITY.md`), mandatory principal-scoped DAL + ESLint/AST enforcement, member OTP auth + sessions, staff auth + Access JWT + Argon2id + HIBP + TOTP MFA, `src/proxy.ts` host isolation & nonce CSP, encrypted backup/restore scripts, and `20/20` Vitest checks (`phase2_foundation_report.md`).

---

## Phase 3A: Security-Critical Features — Done

- [x] **Schema Migration `0001_phase3a.sql` & Seeds:** Added [0001_phase3a.sql](../src/server/db/migrations/0001_phase3a.sql), updated [schema.ts](../src/server/db/schema.ts) and [migrate.ts](../src/server/db/migrate.ts) with starter `lookup_items` (marked for owner review `OI-19`), template-only `notification_templates` (`{otp}/{ref}/{sla}`), `profile_biodata`, `partner_preferences`, `profile_visibility`, `photos`, `photo_hash_bands`, `documents`, `suggestions`, `introductions` (with `trg_intro_require_both_consents`), `meetings`, `doc_sequences`, and hot-path indexes.
- [x] **Case State Machine (`T01`–`T36`):** Built [stateMachine.ts](../src/server/domain/stateMachine.ts) and transactional executor in [cases.ts](../src/server/dal/cases.ts) with optimistic concurrency (`version`), Stage 1 minimum-age enforcement (`18F`/`21M`), `lawyer_review_required` guard, `many_profiles` risk flag, keyset desk queue (`P01`), self-assign (`P02`), and call logs (`P08`).
- [x] **Authorization Enforcement (`P01`–`P45`):** Enforced across all DAL modules including `P06` full-profile view (Desk denied, Matchmaker/Admin logged + watermark), `P07` phone reveal (Matchmaker denied, Desk/Admin logged), `P45` bulk export denied for all, and negative tests across all roles.
- [x] **Upload Pipeline & PDF CDR:** Built [avScanner.ts](../src/server/services/avScanner.ts), [uploadPipeline.ts](../src/server/services/uploadPipeline.ts), [uploads.ts](../src/server/dal/uploads.ts), and `/api/uploads/{photo,document}` + `/api/files/[id]` (`sharp` EXIF/GPS strip + WebP/AVIF + 40 MP bomb guard, 64-bit dHash duplicate bands, `AvScanner` + `pdfjs-dist` + `@napi-rs/canvas` PDF CDR rasterization discarding original PDF, per-file AES-256-GCM DEK, session-bound HMAC signed URLs, `Sec-Fetch-Site` hotlink block).
- [x] **Consent Register:** Built [consents.ts](../src/server/dal/consents.ts) enforcing append-only records, `called_different_number` tracking, and automatic `same_number_consent` + `desk_lead_review` flagging when subject call matches submitter number.
- [x] **Offsite Payment Ledger:** Built `PaymentProvider` / `ManualOffsiteLedger` ([manualOffsiteLedger.ts](../src/server/payments/manualOffsiteLedger.ts), [ledger.ts](../src/server/dal/ledger.ts)) with normalized free-text checks, gapless `doc_sequences`, two-person verification (`verified_by <> recorded_by`), `T12` transition, and two-person voiding (`voided_by <> void_verified_by`).
- [x] **Matching & Introductions:** Built [matching.ts](../src/server/domain/matching.ts) & [matching.ts](../src/server/dal/matching.ts) running within `<= 3` SQL queries (cached lookup ranks + SQL `NOT EXISTS` exclusions), non-identifying candidate summaries (`FR-063`), mutual `share_details` consent gating (`T27`/`T27b`), and meetings (`T28`–`T32`, `T31 -> Closed(Matched)`).
- [x] **Offsite-Payment Guard Engine:** Built [offsitePaymentGuard.ts](../src/server/security/offsitePaymentGuard.ts) (`jsqr` QR decoding + payment field, UPI VPA, `upi://`, IFSC, bank account, and gateway-host detection).
- [x] **Phase 3A Checks Verified (Real Outputs after final edit):**
  - `npm run typecheck`: `TYPECHECK_EXIT=0`
  - `npm run lint`: `LINT_EXIT=0`
  - `npm test` (`vitest run`): `11` test files passed, `28 / 28` tests passed (`TEST_EXIT=0`)
  - `npm run build` (`next build` 16.5.0 Turbopack): `BUILD_EXIT=0`
- [x] Produced Phase 3A Report Artifact (`phase3a_security_features_report.md`).

---

## Files Touched (Phase 3A)

- **Packages:** `package.json`, `package-lock.json` (`sharp@0.35.6`, `pdfjs-dist@6.5.438`, `@napi-rs/canvas@1.2.1`, `jsqr@1.4.0`), `next.config.ts`, `docs/LICENSES.md`
- **Database:** `src/server/db/migrations/0001_phase3a.sql`, `src/server/db/schema.ts`, `src/server/db/migrate.ts`
- **Domain, Payments, Services & Guard:** `src/server/domain/{stateMachine.ts,matching.ts}`, `src/server/payments/{types.ts,manualOffsiteLedger.ts}`, `src/server/services/{avScanner.ts,uploadPipeline.ts}`, `src/server/security/offsitePaymentGuard.ts`
- **DAL & API Routes:** `src/server/dal/{consents.ts,ledger.ts,cases.ts,matching.ts,notifications.ts,uploads.ts,index.ts}`, `src/app/api/{uploads/photo/route.ts,uploads/document/route.ts,files/[id]/route.ts}`
- **Tests & Docs:** `tests/phase3a/*`, `docs/SECURITY.md`, `docs/PROGRESS.md`

---

## Phase 3B: Public Site, Member Portal, Staff Desk & Draft Legal Pages — Done

- [x] **Schema Migration `0002_phase3b.sql` & DAL:** Added `event_enquiries`, `contact_messages`, `content_pages`, `faq_items`, `success_stories`, and `email_verification_tokens` in [0002_phase3b.sql](../src/server/db/migrations/0002_phase3b.sql) and [schema.ts](../src/server/db/schema.ts); built principal-first DAL modules [publicSite.ts](../src/server/dal/publicSite.ts), [memberPortal.ts](../src/server/dal/memberPortal.ts), and [staffPortal.ts](../src/server/dal/staffPortal.ts).
- [x] **Design Tokens, Self-Hosted Fonts & Accessibility:** Installed self-hosted `@fontsource-variable/cormorant-garamond` and `@fontsource/plus-jakarta-sans`; built [globals.css](../src/app/globals.css), [layout.tsx](../src/app/layout.tsx), [AppProviders.tsx](../src/components/AppProviders.tsx), [ConfirmModal.tsx](../src/components/ConfirmModal.tsx) (`<dialog>` + `showModal()`), and [SiteChrome.tsx](../src/components/SiteChrome.tsx) (`useSyncExternalStore` light/dark toggle & equal Reject/Accept cookie banner, mobile call bar, verbatim fraud notice, dynamic copyright).
- [x] **Public Routes & Legal Drafts:** Implemented `/`, `/how-it-works`, `/event-management`, `/contact`, `/thank-you`, `robots.ts`, `sitemap.ts`, `/.well-known/security.txt`, gated empty pages (`/about`, `/plans`, `/faq`, `/success-stories` returning 404 & omitted from nav while unpopulated), and 5 Draft Legal pages under `/legal/{privacy,terms,refunds,cookies,grievance}` marked for qualified Indian lawyer review (`OI-23`).
- [x] **Member Portal (`/login`, `/account/*`):** Built mobile OTP sign-in (`autocomplete="one-time-code"` + cooldown timer), Member Dashboard (`<= 4` SQL queries, milestone timeline, pause/resume, callback request, withdraw modal, optional verified email link `FR-024`), Stage 1 encrypted draft autosave wizard, Stage 2 biodata + preferences + granular category consents (`FR-050`) + `staff_only` visibility defaults (`FR-049`) + identity lock (`FR-051`) + upload widgets, non-identifying Suggestions (`FR-063`), Notifications, Privacy & Data (encrypted JSON export/correction/typed-`DELETE` requests), and Active Sessions.
- [x] **Staff Desk (`/desk/*`):** Built `/desk/setup`, `/desk/login`, `/desk/mfa`, `/desk/queue` (tabs, overdue/SLA highlights, self-assign), `/desk/cases/[id]` (`P06`/`P07` separation, watermark, call logs, consent register, checklist, transitions), `/desk/ledger` (anti-UPI warnings & 2-person verification/voiding), `/desk/review`, `/desk/matching/[caseId]`, `/desk/introductions`, `/desk/meetings`, `/desk/enquiries`, `/desk/messages`, and `/desk/admin` (staff/roles, plans, content, lookups, privacy requests, retention preview→execute, audit log viewer).
- [x] **Phase 3B Checks Verified (Real Outputs after final edit):**
  - `npm run typecheck`: `TYPECHECK_EXIT=0`
  - `npm run lint`: `LINT_EXIT=0`
  - `npm test` (`vitest run`): `13` test files passed, `31 / 31` tests passed (`TEST_EXIT=0`)
  - `npm run build` (`next build` 16.5.0 Turbopack): `BUILD_EXIT=0` (`37` routes built cleanly)
- [x] Produced Phase 3B Report Artifact (`phase3b_ui_and_flows_report.md`).

---

## Phase 4: Polish — Done

- [x] **Loaders, Motion & Top-Layer Polish (`DESIGN.md §6`):** Added warm-gold top route progress bar ([AppProviders.tsx](../src/components/AppProviders.tsx)), CSS top-layer `<dialog>` enter transitions + fluid `clamp()` heading scale ([globals.css](../src/app/globals.css)), route skeleton files (`src/app/loading.tsx`, `src/app/account/loading.tsx`, `src/app/desk/loading.tsx`), `PulsingStatusDot` on OTP cooldown ([MemberLoginClient.tsx](../src/components/MemberLoginClient.tsx)), and XHR upload percentage `<progress>` bar + Cancel support ([Stage2BiodataClient.tsx](../src/components/Stage2BiodataClient.tsx)).
- [x] **Modal, Validation & Cookie/Footer Polish (`UIUX.md §1–3`):** Moved void-reason entry inside top-layer `ConfirmModal` ([ConfirmModal.tsx](../src/components/ConfirmModal.tsx), [DeskLedgerClient.tsx](../src/components/DeskLedgerClient.tsx)) so `<dialog>::backdrop` does not block input; added instant client minimum-age validation (`18F` / `21M`, `aria-describedby`) in [Stage1IntakeWizard.tsx](../src/components/Stage1IntakeWizard.tsx); aligned container max-widths (`1120px` public, `960px` member, `1360px` desk); added footer phone `CopyButton` controls and granular **Necessary (Always On)** + **Analytics (Optional)** toggles in [SiteChrome.tsx](../src/components/SiteChrome.tsx).
- [x] **SSR Authorization, 404 & Error Boundaries:** Added [not-found.tsx](../src/app/not-found.tsx), [error.tsx](../src/app/error.tsx), `AccessDeniedCard` ([UiPrimitives.tsx](../src/components/UiPrimitives.tsx)), and [ssrGuard.ts](../src/lib/ssrGuard.ts) across all 10 role/ownership-gated Desk and Member SSR pages.
- [x] **Phase 4 Checks Verified (Real Outputs after final edit):**
  - `npm run typecheck`: `TYPECHECK_EXIT=0`
  - `npm run lint`: `LINT_EXIT=0`
  - `npm test` (`vitest run`): `13` test files passed, `31 / 31` tests passed (`TEST_EXIT=0`)
  - `npm run build` (`next build` 16.5.0 Turbopack): `BUILD_EXIT=0` (`37` routes built cleanly)
- [x] Produced Phase 4 Polish Report Artifact (`phase4_polish_report.md`).

---

## Phase 5: Verification — Done

- [x] **100k-Profile Encrypted SQLCipher Benchmark & `EXPLAIN QUERY PLAN`:** Built [benchmark-100k.ts](../scripts/benchmark-100k.ts) and [query-plan-and-benchmark.test.ts](../tests/phase5/query-plan-and-benchmark.test.ts); seeded `100,000` accounts/profiles/cases (`6148ms`), confirmed zero full-table scans (`0.026 ms`–`56.192 ms` across hot paths), and recorded real outputs in [PERFORMANCE.md](PERFORMANCE.md).
- [x] **Full End-to-End Lifecycle, Host Isolation, Audit Chain & Static Accessibility:** Built [e2e-security-a11y-check.test.ts](../tests/phase5/e2e-security-a11y-check.test.ts) verifying Stage 1 → Verification → 2P Ledger → Stage 2 → Active → Match → Mutual Consent → Meeting → `Closed(Matched)` with valid cryptographic SHA-256 `verifyAuditChain`, strict `www`/`desk` `proxy` isolation, `alt=`/font-CDN/zero-payment checks across every `.tsx` file.
- [x] **Security & Pre-Launch Documentation:** Updated [SECURITY.md](SECURITY.md), authored [PERFORMANCE.md](PERFORMANCE.md) & [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md), and produced `phase5_verification_report.md`.
- [x] **Final Verification Suite Results (Real Outputs after final code edit):**
  - `npm run typecheck`: `TYPECHECK_EXIT=0`
  - `npm run lint`: `LINT_EXIT=0` (0 errors, 0 warnings)
  - `npm test` (`vitest run`): `15` test files passed, `34 / 34` tests passed (`TEST_EXIT=0`)
  - `npx tsx scripts/benchmark-100k.ts`: `BENCH_EXIT=0` (`100,000` rows, zero full `SCAN`s)
  - `npm audit --omit=dev`: `found 0 vulnerabilities` (`AUDIT_EXIT=0`)
  - `npm run build` (`next build` 16.5.0 Turbopack): `BUILD_EXIT=0` (`37` routes built cleanly)

---

## Known Gaps / Owner & Legal Launch Gate

- Complete pre-launch owner & legal items in [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md) (`OI-01`..`OI-26`: legal entity name, GSTIN, Grievance Officer, lawyer review of draft legal pages, production `.env` secrets, BitLocker/VeraCrypt + Cloudflare Access setup, and live staging browser check).

---

## Project Status

**All 5 Engineering Phases (Phase 1 Discovery → Phase 2 Foundation → Phase 3A/3B Build → Phase 4 Polish → Phase 5 Verification) are COMPLETE.**
