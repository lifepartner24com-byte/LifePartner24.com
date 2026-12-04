# Lifepartner24 Matrimony: Product Requirements Document (PRD)

| Field | Value |
|---|---|
| Product | lifepartner24.com, a matrimony service run by a registration desk |
| Document status | Phase 1 draft, waiting for operator approval |
| Last updated | 2026-12-03 |
| Related docs | [TRD.md](TRD.md), [APP_FLOW.md](APP_FLOW.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), [OPEN_ITEMS.md](OPEN_ITEMS.md) |

> Items marked **TODO(OI-xx)** are unknown. Each one is tracked in [OPEN_ITEMS.md](OPEN_ITEMS.md). No business facts, prices, statistics, testimonials or legal claims have been made up for this document.

---

## 1. Product summary

Lifepartner24 is a matrimony service where staff do the work. **It is not a self-service browse-and-search site.** The website does five things:

1. Takes in registration requests from families and individuals (mobile OTP account, then a short Stage 1 intake).
2. Gives the registration desk a queue to call, verify, record consent and record offsite payments.
3. Collects full biodata and photos (Stage 2) only after the desk approves the case.
4. Helps matchmakers rank candidates. Staff approve every suggestion, and contact details are shared only after both parties consent.
5. Shows members where their case stands. Notifications never contain personal details.

A secondary service, **Event Management**, has its own page and enquiry form.

### 1.1 Brand facts (supplied by the operator; use exactly as written)

| Item | Value |
|---|---|
| Name | Lifepartner24 (descriptor: Matrimony) |
| Domain | lifepartner24.com |
| Tagline | "Your Dream Partner, Our Commitment". The banner misspells it as "Commentment"; that spelling must never appear. |
| Communities line | "All Hindu Castes · All Christian Denominations". The site builds this line from data so more communities can be added. |
| Secondary service | Event Management (singular) |
| Phones | +91 92914 56431, +91 78010 13853 (as tel: links) |
| Email (interim) | Lifepartner24.com@gmail.com. TODO(OI-05): replace with a domain mailbox before launch. |
| Address | 1-9-1088/31/13, OU Road, Vidya Nagar, Hyderabad - 500 044 |
| Palette | Deep navy (text), warm gold (the only accent), ivory (surfaces). Crimson and magenta appear only inside the logo. |
| Logo | The circular mark (couple, intertwined rings, magenta arc with two dots) traced to SVG with light and dark variants and a favicon. The full banner is never used as a header image. |

### 1.2 Goals

- G1. Turn a phone visit into a desk-ready case in under 3 minutes of the visitor's time (Stage 1 is deliberately short).
- G2. Give desk staff one place to see who to call next, what to verify and what happened on each call.
- G3. Make consent provable: for every listed person, the system shows who consented, when, how and on which call.
- G4. Keep payment completely off the website, with a two-person-verified internal ledger.
- G5. Protect sensitive personal data (religion, caste, horoscope, income, family, photos, contact details) by keeping it staff-only by default.
- G6. Run on the client's own desktop and still be safely reachable from the public internet.

### 1.3 Non-goals (explicitly out of scope)

- Public profile listings, public member search, or member photos anywhere on the public site.
- Members browsing or searching other members. Members only see suggestions that staff have approved.
- Members messaging each other in the app. All introductions go through the desk.
- Any online payment: no forms, buttons, links, QR codes, UPI IDs, bank details, gateway SDKs or checkout pages.
- Made-up content: no invented testimonials, success stories, member counts or "guaranteed" claims.
- Native mobile apps. The responsive web app is mobile-first.

---

## 2. Users and roles

| Actor | Description | How they get access |
|---|---|---|
| Visitor | Anyone on the public site | None needed |
| Submitter (member account) | The person who verifies a mobile number and registers one or more profiles | Mobile OTP |
| Subject | The person being listed (self, son, daughter, brother, sister, friend or relative). Must be an adult who personally consents. | No login of their own unless they are also the submitter (see OI-31) |
| Registration Desk | Calls submitters, verifies, records consent, explains the service and the offsite payment | Staff login: Cloudflare Access, then password, then TOTP |
| Matchmaker | Reviews full profiles, ranks candidates, approves suggestions, handles introductions | Same as above |
| Accounts | Records and verifies offsite payments, issues receipts and GST invoices, handles refunds and reconciliation | Same as above |
| Admin | Manages staff and roles, content, settings, retention jobs and the audit log | Same as above |
| System | Background jobs: SLA timers, expiry, notifications, retention previews, backups | Not applicable |

The staff roster and where each person works from are unknown: TODO(OI-03).

---

## 3. How the business works (the product follows this process; it is not redesigned)

1. A visitor enters a mobile number. OTP verification creates the **Account** (the submitter).
2. The submitter registers one or more **Profiles** and records their relationship to each subject.
3. **Stage 1 intake** collects a short set of basics, and the case joins the desk queue.
4. The desk **calls** the submitter's registered number. On the call they explain the service, confirm details, verify the subject's age, and confirm that the subject knows about and consents to the listing.
5. **Payment happens offsite.** The desk explains the process and shares payment details only on the call. Staff record the received payment in the internal ledger, and a second staff member verifies it.
6. When payment is confirmed and the case is approved, **Stage 2** opens: full biodata and photos.
7. Staff review the profile. The system ranks candidates, and **staff approve every suggestion**.
8. If the member likes a suggestion, the **other party's case is flagged** and the desk is notified. The member's notification says only "our registration desk will call you".
9. The desk calls both parties, **records each party's consent to share details**, shares the details and arranges meetings.
10. The case **closes** as Matched, Withdrawn, Expired or Rejected. Retention and deletion rules then apply.

The authoritative state machine is in [APP_FLOW.md §3](APP_FLOW.md#3-case-state-machine-authoritative).

---

## 4. Functional requirements

Requirement IDs (FR-xxx) are used by tests in TEST_PLAN.md (Phase 5).

### 4.1 Public site

| ID | Requirement |
|---|---|
| FR-001 | Pages: Home, How it works (the 10 steps in plain language), About (real content only; TODO OI-20), Plans (shown only if the owner supplies plans and agrees to publish prices; information only with no purchase buttons; OI-01/OI-02), Event Management with enquiry form, FAQ accordion (real content only), Success stories (only real, consented stories; hidden while empty), Contact, Thank-you, custom 404 and 500. |
| FR-002 | Sections with no real content (About text, FAQ, Success stories, Plans) are **hidden**, not filled with placeholders. Navigation never links to a hidden page. |
| FR-003 | Header: clickable logo linking home; both phone numbers as `tel:` links top-right on desktop; a sticky tap-to-call button on mobile; mobile nav; dark-mode toggle; skip-to-content link. |
| FR-004 | Utilities: back-to-top, scroll progress bar, floating call/WhatsApp button (WhatsApp is shown only once the owner confirms a WhatsApp number, OI-12), copy buttons for phone and email. |
| FR-005 | Contact form and Event enquiry form: honeypot, per-IP and per-phone rate limits, Cloudflare Turnstile, consent checkbox with a link to the privacy policy, success/error states, and a redirect to the thank-you page. |
| FR-006 | Cookie banner with granular categories (necessary, analytics). "Reject" is as prominent as "Accept". Analytics stay blocked until the visitor consents. |
| FR-007 | Fraud notice in the footer, on How it works and on the member dashboard, word for word: "Lifepartner24 will never ask for payment through this website, by link, or by QR code. Payment details are shared only by our registration desk on a call to the number you registered. Pay only to the account in the name of [legal business name]. Never share your OTP or password with anyone." The legal business name is TODO(OI-04), and the site does not launch until it is filled in. |
| FR-008 | Footer: address, phones, email, legal business name, GSTIN (OI-06), grievance officer link (OI-07), legal pages, social links (only if supplied, OI-08), copyright year computed at runtime. |
| FR-009 | No public page renders any member data, photo or count. |
| FR-010 | SEO: unique titles and descriptions, canonical URLs, OG/Twitter image, sitemap.xml, robots.txt, JSON-LD (Organization/LocalBusiness only, using supplied facts). Member and staff areas are `noindex` and disallowed in robots.txt. |

### 4.2 Member authentication and account

| ID | Requirement |
|---|---|
| FR-020 | Login uses an Indian mobile number (+91, 10 digits starting 6–9) with an SMS OTP. There are no passwords. |
| FR-021 | OTP: 6 digits, expires after 5 minutes, at most 5 verification attempts per code, resend cooldown that grows (30 s, 60 s, 120 s…), at most 5 sends per number per hour and 10 per day, per-IP limits, Turnstile before sending, and a global daily SMS budget circuit breaker. Proposed defaults; confirm in OI-33. |
| FR-022 | The response is the same whether or not a number already has an account, so the form cannot be used to check who is registered. |
| FR-023 | Session management page: list active sessions (device summary, last seen, approximate location omitted for privacy) and revoke one or all. |
| FR-024 | Optional email verification by link. Email is used only for notifications the member has opted into. |
| FR-025 | Account actions: edit contact preferences, pause a profile, withdraw a case, delete a profile, delete the account, export my data, request a correction. Destructive actions require a confirmation modal; deletion also requires typing a confirmation word. |

### 4.3 Stage 1 intake (short)

| ID | Requirement |
|---|---|
| FR-030 | Multi-step, mobile-friendly form with a progress indicator. Each step autosaves to the server (draft; optimistic UI allowed). Drafts that are abandoned expire (proposed 90 days, OI-17). |
| FR-031 | Fields: who the profile is for (self, son, daughter, brother, sister, friend, relative); subject's name; gender; date of birth (age computed automatically); marital status; religion; community details (Hindu: caste and optional sub-caste; Christian: denomination; lists come from data with an "Other, please specify" option); city and state; education summary; occupation summary; submitter's relationship; preferred call time window; preferred language for the call; consent declarations. |
| FR-032 | Minimum age is enforced on the client and the server, at intake and on every later DOB edit. Defaults are 18 for women and 21 for men (confirm, OI-15). Under-age submissions are blocked with a neutral message and never stored as a case. **Ages and dates of birth are self-declared and are not ID-verified** (no Aadhaar, PAN, or other ID documents are collected; see OI-47). |
| FR-033 | Required declarations: (a) "I am authorised by [subject name] to register them"; (b) "[subject name] is an adult and knows about this registration"; (c) privacy notice acknowledged; (d) "I understand the desk will call my registered number, and payment is never taken on this website". |
| FR-034 | If the submitter says the subject cannot consent for themselves, intake is accepted but the case is flagged `lawyer_review_required` and cannot reach ConsentVerified until the lawyer-defined handling is in place (OI-30). |
| FR-035 | On submit the member sees their case reference (random code such as `LP-7K3M-Q9`) and "Our registration desk will call you within {SLA}" (SLA from settings, OI-16). |
| FR-036 | Accounts that submit an unusual number of profiles (proposed more than 3 open profiles) are flagged for desk review. They are not blocked automatically. |

### 4.4 Stage 2 full biodata (opens only after desk approval)

| ID | Requirement |
|---|---|
| FR-040 | Available only when the case is in `Stage2Open` (editable) or `Stage2Received` (read-only until review sends it back). |
| FR-041 | Personal: full name, DOB, time and place of birth (optional), height, weight, complexion, body type, physical condition/disability (optional), mother tongue, languages known, marital status, number of children (if applicable), diet, smoking, drinking, hobbies. |
| FR-042 | Religion/community. Hindu: caste, sub-caste, gotra (optional), nakshatra and rashi (optional), manglik/dosham (optional), horoscope upload (optional). Christian: denomination, church/diocese (optional). All lists come from data. |
| FR-043 | Education and career: highest qualification, institution, additional qualifications, occupation, designation, employer, employment type, work city, annual income (optional, private by default). |
| FR-044 | Family: father's name and occupation, mother's name and occupation, siblings (count, married/unmarried), family type (joint/nuclear), family status/values, native place, current residence, property/assets (optional), family contact person. |
| FR-045 | Partner preferences: age range, height range, marital status, religion/community/caste/denomination, education, occupation, location, diet, other expectations. Each preference can be marked **strict** (hard filter) or **preferred** (soft weight). |
| FR-046 | Contact: submitter phone (verified, read-only), alternate phone, address/city. Contact details are **never** shown to another party through the website; the desk shares details by phone after both parties consent. |
| FR-047 | Documents: optional biodata PDF; horoscope (PDF or image, optional). Photos: **minimum 2, maximum 6** (proposed, confirm OI-34). JPEG, PNG, WebP or HEIC input up to 10 MB; at least 600 px on the short edge. Biodata or horoscope PDF up to 5 MB and 10 pages. |
| FR-048 | Upload declaration on every photo or document: "I have the right to share this, and the person shown has agreed to its use for matchmaking by Lifepartner24." |
| FR-049 | Per-field-group visibility for sensitive groups (religion, caste, horoscope, income, family, photos, contact). Defaults are the most private setting (`staff_only`). Nothing in these groups is shown to another party until that party's introduction reaches BothConsented **and** the owner has opted that group in for sharing. |
| FR-050 | Explicit, granular, logged consent with a stated purpose for each sensitive category the member provides (religion, caste, horoscope, photos, income, family data). Without consent for a category, that field cannot be saved. |
| FR-051 | After `ConsentVerified`, identity fields (subject name, gender, DOB) are locked. Changes go through a correction request handled by the desk, and the age check runs again. Other edits made after Active go to a "changes pending review" diff for staff. |

### 4.5 Member dashboard

| ID | Requirement |
|---|---|
| FR-060 | "My profiles" list. Each card shows the subject's first name, relationship, case reference and a friendly status timeline (mapping in §6). |
| FR-061 | A next-step message for every state, for example "Our registration desk will call you within {SLA}" or "Please complete your full profile". |
| FR-062 | Upload tasks appear when Stage 2 opens, with upload progress bars. |
| FR-063 | Suggestions show a **non-identifying summary** only (age, height, community, education level, occupation category, state/city region), with no name and no photo, until the counterparty has consented to share with this member (OI-35). Actions: "Interested" (optimistic UI) and "Not for us". |
| FR-064 | In-app notifications list with read state (optimistic UI). |
| FR-065 | "Request a call-back" button with a preferred time window (idempotent; at most one open request per case). |
| FR-066 | Withdraw case, pause profile, delete profile/account. |
| FR-067 | Timeline step "Payment" is information only: "Our desk will explain this on your call. We never take payment on this website." It shows the fraud notice and has no payment UI. |

### 4.6 Staff area

| ID | Requirement |
|---|---|
| FR-080 | Separate host (proposed `desk.lifepartner24.com`) behind Cloudflare Access, then password (Argon2id), then mandatory TOTP. A first-run admin setup forces a strong password and MFA enrolment. There are no default credentials. |
| FR-081 | **Desk queue**: new cases, callbacks due, overdue items highlighted, attempt counter, scheduled callbacks, one-click `tel:` link, keyset-paginated list with skeleton rows and infinite scroll. |
| FR-082 | **Call log**: each attempt records the called party (submitter/subject/counterparty), whether a subject-consent call went to a number different from the submitter's, outcome, notes, the recording-notice and recording-consent flags, and the next callback. |
| FR-083 | **Verification checklist** (all items required before ConsentVerified): identity of the submitter, relationship, subject consent (spoken with the subject), minimum age (self-declared), service explained, offsite payment explained, recording notice (if recorded). |
| FR-084 | **Consent register**: an append-only record per profile of who consented, when, how, the call reference, whether the subject-consent call went to a different number than the submitter's (if the same number, the case is automatically flagged for desk-lead review), notice version and purpose. A withdrawal is a new record. A profile cannot reach Active without the subject's own listing consent. |
| FR-085 | **Payment ledger** (record-keeping only): case, plan, amount, mode (UPI, bank transfer, cash), transaction reference/UTR, date received, recorded-by, verified-by (**must be a different staff member**), receipt number, GST invoice, refund records, reconciliation report. The ledger **never** stores the payer's bank account number, UPI ID, card data or screenshots; `transaction_ref` and all ledger free-text fields (`notes`, `void_reason`, `amount_override_reason`) reject text resembling a UPI ID, bank account number, or card number (app validation plus DB `CHECK` constraints where feasible), with a UI warning next to those fields. Free-text input is normalised (spaces, hyphens, dots stripped) before the digit and UPI checks, so spaced, hyphenated or dotted digit strings are rejected too. Voiding a verified ledger entry or refund requires a non-empty `void_reason` and verification by a second staff member (different from the person who voided it). Financial records (`payment_ledger_entries`, `refunds`, `invoices`) cannot be deleted, and `amount`, `transaction_ref`, `received_on`, and `recorded_by` are immutable after verification. A case cannot move to PaymentConfirmed without a verified entry. |
| FR-086 | **Approval**: approve or reject with a reason, then trigger the Stage 2 request (the member is notified with no personal details). |
| FR-087 | **Profile review**: completeness check, photo and document moderation, duplicate detection (phone keyed-hash, photo perceptual hash, name+DOB keyed-hash), flags for suspicious submitters. |
| FR-088 | **Matching**: deterministic scoring (hard filters plus weighted soft criteria; see TRD §9), ranked candidates for the matchmaker, approval of each suggestion, every introduction/response/meeting recorded, and B's consent recorded before any identifying detail of B reaches A (and the same in reverse). |
| FR-089 | **Notifications**: template-based only, no personal data in SMS/WhatsApp/email, opt-outs respected, delivery log. |
| FR-090 | **Meetings**: schedule, record outcome, follow-up date. |
| FR-091 | **Event enquiries**: lead list with status (new, contacted, quoted, won, lost, closed). |
| FR-092 | **Admin**: audit log viewer, content editor (FAQ, success stories, plans, pages), lookup lists editor, user and role management, settings (office hours, SLAs, minimum ages, limits), retention job controls with a preview before any delete. |
| FR-093 | **Hard rules**: no bulk export of member data; every full-profile view is logged; staff see only assigned cases unless their role allows more; a visible watermark (staff name and timestamp) on full-profile screens; access outside office hours alerts the admin. |
| FR-094 | Staff login screen has a password-visibility toggle and generic errors, and applies lockout and backoff. |

---

## 5. Staff permission matrix (authoritative; enforced server-side and tested)

Legend: **✓** allowed for all records in scope · **A** only cases assigned to that staff member · **Q** unassigned new-case queue with masked fields (first name, city, state, age; phone shown only after self-assignment) · **L** limited fields (listed in the notes) · **2P** two-person rule (the actor cannot be the same person as the recorder) · **✗** denied. Deny by default: anything not listed is denied.

| # | Permission | Desk | Matchmaker | Accounts | Admin | Notes |
|---|---|---|---|---|---|---|
| P01 | View new-case queue | Q | ✗ | ✗ | ✓ | |
| P02 | Self-assign a case | ✓ | ✓ (cases in Stage2Received or later) | ✗ | ✓ | |
| P03 | Assign or reassign others | ✗ | ✗ | ✗ | ✓ | |
| P04 | View case summary (ref, state, timeline) | A | A | L | ✓ | Accounts: ref, submitter first name, plan, state, ledger status |
| P05 | View Stage 1 details | A | A | ✗ | ✓ | |
| P06 | View full profile (Stage 2), logged and watermarked | ✗ | A | ✗ | ✓ | OI-36: owner option to grant Desk assigned-case Stage 2 access if needed |
| P07 | Reveal phone numbers (decrypt, logged) | A | ✗ | ✗ | ✓ | OI-36: owner option to grant Matchmakers phone reveal if they make calls |
| P08 | Log a call attempt / schedule a callback | A | A | ✗ | ✓ | |
| P09 | Complete the verification checklist | A | ✗ | ✗ | ✓ | |
| P10 | Record listing / sensitive-category consent | A | ✗ | ✗ | ✓ | |
| P11 | Record introduction share-consent | A | A | ✗ | ✓ | |
| P12 | View consent register | A | A | ✗ | ✓ | |
| P13 | Select plan, move to PaymentPending | A | ✗ | ✗ | ✓ | |
| P14 | Record a ledger entry | ✗ (OI-37) | ✗ | ✓ | ✓ | |
| P15 | Verify a ledger entry | ✗ | ✗ | 2P | 2P | Verifier ≠ recorder, enforced in the DAL and by a DB CHECK |
| P16 | View ledger | L | ✗ | ✓ | ✓ | Desk: only "verified payment exists: yes/no" for assigned cases |
| P17 | Void entry / record refund | ✗ | ✗ | ✓ + 2P verify | ✓ + 2P verify | |
| P18 | Generate receipt / GST invoice | ✗ | ✗ | ✓ | ✓ | Blocked until GSTIN and invoice format are set (OI-06) |
| P19 | Reconciliation report | ✗ | ✗ | ✓ | ✓ | Financial fields only, no biodata |
| P20 | Approve or reject a case after payment | A (OI-38) | ✗ | ✗ | ✓ | |
| P21 | Trigger Stage 2 request | A | ✗ | ✗ | ✓ | |
| P22 | Moderate photos and documents | ✗ | A | ✗ | ✓ | |
| P23 | Review duplicates / risk flags | ✓ | ✓ | ✗ | ✓ | Shows only the conflicting attribute, not the full profiles |
| P24 | Move UnderReview to Active or back to Stage2Open | ✗ | A | ✗ | ✓ | |
| P25 | Run matching / view ranked candidates | ✗ | A | ✗ | ✓ | Candidate cards are limited until a full view is opened (logged) |
| P26 | Approve and send suggestions | ✗ | A | ✗ | ✓ | |
| P27 | Manage introductions (contact counterparty, record responses) | A | A | ✗ | ✓ | |
| P28 | Mark details shared (needs both consents) | A | A | ✗ | ✓ | |
| P29 | Schedule meetings / record outcomes | A | A | ✗ | ✓ | |
| P30 | Send a template notification manually | A | A | ✗ | ✓ | |
| P31 | Edit notification templates | ✗ | ✗ | ✗ | ✓ | |
| P32 | Event enquiries: view and update | ✓ | ✗ | ✗ | ✓ | OI-39: dedicated event staff? |
| P33 | Contact messages: view and update | ✓ | ✗ | ✗ | ✓ | |
| P34 | Content editor (FAQ, stories, pages) | ✗ | ✗ | ✗ | ✓ | |
| P35 | Plans editor | ✗ | ✗ | ✗ | ✓ | |
| P36 | Lookup lists editor | ✗ | ✗ | ✗ | ✓ | |
| P37 | Staff and role management, MFA reset | ✗ | ✗ | ✗ | ✓ | An admin cannot change their own roles |
| P38 | Audit log viewer | ✗ | ✗ | ✗ | ✓ | |
| P39 | Settings | ✗ | ✗ | ✗ | ✓ | |
| P40 | Retention preview | ✗ | ✗ | ✗ | ✓ | |
| P41 | Retention execute | ✗ | ✗ | ✗ | ✓ | Typed confirmation; the preview must be under 24 h old |
| P42 | Process deletion/correction requests | L (view, acknowledge) | ✗ | ✗ | ✓ | |
| P43 | Withdraw a case on the member's request | A | A | ✗ | ✓ | |
| P44 | Reject any open case (fraud/abuse/legal) | ✗ | ✗ | ✗ | ✓ | |
| P45 | **Bulk export of member data** | ✗ | ✗ | ✗ | ✗ | Hard rule. No such endpoint exists. |

**Member permissions** (always scoped to `account_id = principal.accountId`): read/update own account and sessions; create and read own profiles and cases; edit Stage 1 drafts and submitted Stage 1 data until DeskCallPending is picked up; edit Stage 2 while Stage2Open; respond only to suggestions that were approved and sent to own cases; request a callback; withdraw; pause; delete; export own data. Members can never reach staff routes; the staff host refuses member cookies.

**Cross-cutting staff rules**: every permission check is written to the audit log when it is denied, and full views are logged when allowed. Access outside office hours (OI-03) is allowed but creates an admin alert. Changing roles rotates the affected user's sessions.

---

## 6. Member-facing timeline (maps internal states to friendly steps)

| Step shown to member | Internal states | Message shown |
|---|---|---|
| 1. Request received | Submitted, DeskCallPending | "Our registration desk will call {masked number} within {SLA}." |
| 2. Desk call | Called | "Thank you for speaking with us. We're completing your verification." |
| 3. Verified | ConsentVerified | "Verification complete. Our desk will explain the membership on the call." |
| 4. Payment (information only) | PaymentPending, PaymentConfirmed | "Our desk explains payment on the call. We never take payment on this website." + fraud notice |
| 5. Full profile | Approved, Stage2Open, Stage2Received | "Please complete your full profile and photos." / "Received. Our team will review it." |
| 6. Review | UnderReview | "Our team is reviewing your profile." |
| 7. Active | Active, MatchSuggested | "Your profile is active. Suggestions approved by our matchmakers appear here." |
| 8. Introductions | MemberInterested, CounterpartyFlagged, BothConsented, MeetingScheduled | "Our registration desk will call you." (no counterparty details in notifications) |
| 9. Closed | Closed(*) | Outcome-specific neutral text, plus what happens to the data next |

---

## 7. Notifications (templates only, no personal data)

| Key | Trigger | Channels | Body (draft; DLT template approval needed for SMS, OI-10) |
|---|---|---|---|
| otp | Login | SMS | "{otp} is your Lifepartner24 login code. Valid 5 minutes. Never share it. Lifepartner24 will never ask for payment by link or QR." |
| request_received | T01 | SMS, in-app | "Lifepartner24: we received your request {ref}. Our registration desk will call you." |
| missed_call | No-answer attempt | SMS, in-app | "Lifepartner24: we tried to call you about {ref}. Our registration desk will try again, or request a call-back by logging in." |
| stage2_open | T16 | SMS, email, in-app | "Lifepartner24: the next step for {ref} is ready. Please log in to continue." |
| changes_requested | T19 | SMS, in-app | "Lifepartner24: our registration desk will call you about {ref}." |
| profile_active | T20 | SMS, in-app | "Lifepartner24: {ref} is now active." |
| new_suggestion | T22 | SMS, in-app | "Lifepartner24: there is an update for {ref}. Please log in." |
| desk_will_call | Introduction events | SMS, in-app | "Lifepartner24: our registration desk will call you regarding {ref}." |
| case_closed | Any Closed | in-app (+SMS if transactional) | Neutral outcome text |

Only these variables are allowed: `{otp}`, `{ref}`, `{sla}`. A test fails the build if a template references any other variable.

---

## 8. Non-functional requirements

| ID | Requirement | Target / proposal |
|---|---|---|
| NFR-01 | Mobile-first, responsive | No horizontal scroll at 320/375/768/1024/1440 px |
| NFR-02 | Performance | Lighthouse mobile Performance ≥ 90 on public pages; CLS < 0.1; staff list endpoints p95 < 300 ms server time at 100k fake profiles on the target desktop; ranking candidates for a matchmaker p95 < 1 s |
| NFR-03 | Accessibility | WCAG 2.2 AA; axe clean; keyboard reachable; reduced-motion honoured |
| NFR-04 | Security | See TRD §6 and, in Phase 2, SECURITY.md (STRIDE plus evidence table) |
| NFR-05 | Privacy | DPDP Act 2023 and the DPDP Rules (verify which provisions are in force at launch; OI-23) |
| NFR-06 | Availability | Best effort from a desktop host; downtime is expected during power or internet outages and is disclosed honestly. No uptime claim is published. |
| NFR-07 | Backup | RPO 1 h to a second local drive; RPO 24 h off-machine; RTO under 4 h using the documented restore script (proposals, OI-26) |
| NFR-08 | Languages | English at launch; i18n-ready structure for Telugu and Hindi (OI-14). Translations must come from a human. |
| NFR-09 | Browsers | Current and previous major versions of Chrome, Edge, Firefox and Safari; Android Chrome; iOS Safari 16+ |
| NFR-10 | Data residency | All primary data on the client's desktop in India; third parties receive only what each needs (SMS gets phone number and OTP; email gets address and template) |

---

## 9. Retention (proposals; confirm with owner and lawyer, OI-17)

| Data | Proposed retention | Action |
|---|---|---|
| Abandoned Stage 1 drafts | 90 days after last edit | Hard delete |
| Closed case (all outcomes) | 1 year after closing | Delete profile, biodata, photos and documents; anonymise the case shell |
| Payment ledger, invoices, refunds | Statutory period for tax records (CA to confirm) | Keep financial fields; unlink personal data beyond what invoices legally need |
| Consent records | As long as the related data exists, plus the limitation period (lawyer) | Keep as evidence |
| Audit log | 3 years (proposal) | Purge with an offline maintenance script |
| OTP challenges | 24 h | Hard delete |
| Expired sessions | 30 days after expiry | Hard delete |
| Contact messages / event enquiries | 1 year after last activity | Hard delete |
| Notification delivery log | 1 year | Hard delete |
| Backups | 30 daily + 12 monthly copies | Deleted data can survive in backups until rotation; the privacy policy must disclose this |

---

## 10. Success measures (operational only; never published as marketing claims)

- Median time from Submitted to first call attempt, compared with the SLA.
- Share of callbacks completed on time.
- Share of cases with a complete consent record before Active (target 100%, enforced by the system).
- Ledger entries verified within 1 business day.
- Zero personal data in notification bodies (enforced by test).

---

## 11. Assumptions (made for this draft; each can be overturned)

| # | Assumption |
|---|---|
| A1 | The host is one Windows 10/11 desktop in the Hyderabad office with a reliable broadband connection. OS and edition to be confirmed (OI-24). |
| A2 | Matching is between a male and a female profile, as is usual for this kind of service. Gender options in intake are Male and Female (OI-32). |
| A3 | One open case per profile at a time. Renewing after Expired creates a new case. |
| A4 | A profile can have at most one introduction in BothConsented or MeetingScheduled at a time; many suggestions can be open at once (OI-40). |
| A5 | Desk calls happen on the business's own phones, outside the system. The system stores no call recordings, only flags and notes (OI-29). |
| A6 | Pausing a profile is a flag, not a state. It stops new suggestions without changing the case state. Whether pausing extends validity is OI-41. |
| A7 | Membership validity starts at Active (OI-42). |
| A8 | Photo limits are 2 minimum and 6 maximum (OI-34). |
| A9 | Suggestions show non-identifying summaries until there is pair-specific consent (OI-35). |
| A10 | Members do not need an AI bio-writing helper at launch. The OpenAI integration stays behind a feature flag that is off by default (OI-43). |
| A11 | Analytics are a first-party, cookieless page-view counter loaded only after consent (OI-21). |
| A12 | The staff area uses its own subdomain so Cloudflare Access (one-time PIN by staff email) can protect it as a separate application. |
| A13 | **Ages are self-declared and not ID-verified.** The system enforces minimum-age rules on the declared DOB and requires verbal confirmation on the desk call, without collecting government IDs (OI-47). |

## 12. Open questions for the operator

The full list with owners and blocking phases is in [OPEN_ITEMS.md](OPEN_ITEMS.md). The launch-critical ones are: OI-01/02 (plans and whether prices are public), OI-04 (legal business name for the fraud notice), OI-05 (domain email), OI-06 (GSTIN), OI-07 (grievance officer), OI-10 (SMS provider and DLT), OI-15 (minimum ages), OI-17 (retention), OI-23 (lawyer review), OI-24 (host machine), OI-26 (off-machine backup target), OI-44 (CSP versus static generation).
