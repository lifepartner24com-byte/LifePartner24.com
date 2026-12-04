# Lifepartner24: Application Flows

| Field | Value |
|---|---|
| Status | Phase 1 draft, waiting for operator approval |
| Last updated | 2026-12-03 |
| Related | [PRD.md](PRD.md), [TRD.md](TRD.md), [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) |

---

## 1. Route map

| Host | Path | Audience | Rendering | Indexed |
|---|---|---|---|---|
| www | `/` | Public | See OI-44 | Yes |
| www | `/how-it-works` | Public | | Yes |
| www | `/about` | Public (hidden until real content exists) | | Yes |
| www | `/plans` | Public (only if the owner publishes plans) | | Yes |
| www | `/event-management` | Public + enquiry form | | Yes |
| www | `/faq` | Public (hidden until real content exists) | | Yes |
| www | `/success-stories` | Public (hidden until real, consented content exists) | | Yes |
| www | `/contact`, `/thank-you` | Public | | contact yes, thank-you no |
| www | `/legal/privacy`, `/legal/terms`, `/legal/refunds`, `/legal/cookies`, `/legal/grievance` | Public | | Yes |
| www | `/login` | Visitor | Dynamic | No |
| www | `/account` (dashboard), `/account/profiles/new`, `/account/profiles/[id]`, `/account/profiles/[id]/intake`, `/account/profiles/[id]/biodata`, `/account/suggestions`, `/account/notifications`, `/account/sessions`, `/account/privacy` (export, deletion, correction) | Member | Dynamic, `no-store` | No (`noindex`, robots disallow) |
| www | `/api/auth/*`, `/api/uploads/*`, `/api/files/*`, `/api/forms/*`, `/api/webhooks/*` | Mixed | Route handlers | No |
| www | `/.well-known/security.txt`, `/robots.txt`, `/sitemap.xml` | Public | Static | Not applicable |
| desk | `/desk/login`, `/desk/mfa`, `/desk/setup` (first run only) | Staff | Dynamic | No |
| desk | `/desk/queue`, `/desk/cases/[id]`, `/desk/consents`, `/desk/ledger`, `/desk/review`, `/desk/matching/[caseId]`, `/desk/introductions`, `/desk/meetings`, `/desk/enquiries`, `/desk/messages`, `/desk/admin/*` (staff, roles, content, plans, lookups, templates, settings, retention, audit) | Staff (per matrix) | Dynamic, `no-store` | No |

Staff paths return 404 on the www host. Member paths return 404 on the desk host.

---

## 2. Visitor to submitted case

```mermaid
flowchart TD
  V["Visitor on phone or laptop"] --> L["/login: enter +91 mobile"]
  L --> TS{"Turnstile + rate limits OK?"}
  TS -- no --> E1["Generic error / 429 with Retry-After"]
  TS -- yes --> OTP["SMS OTP sent (same response for new and existing numbers)"]
  OTP --> VER{"OTP correct, not expired, attempts < 5?"}
  VER -- no --> E2["Error; after 5 failures the code is burned"]
  VER -- yes --> ACC["Account created or found; session rotated"]
  ACC --> DASH["/account dashboard"]
  DASH --> NEW["Add a profile: who is this for?"]
  NEW --> S1["Stage 1 multi-step intake (autosave drafts)"]
  S1 --> AGE{"Age >= minimum for gender?"}
  AGE -- no --> BLK["Blocked with neutral message; nothing stored as a case"]
  AGE -- yes --> DEC{"All declarations ticked?"}
  DEC -- no --> S1
  DEC -- yes --> SUB["Submit: case created, ref LP-XXXX-XX"]
  SUB --> Q["Case state Submitted then DeskCallPending; desk queue"]
  Q --> MSG["Member sees: Our registration desk will call you within SLA"]
```

---

## 3. Case state machine (authoritative)

### 3.1 Diagram

`Closed` has four outcomes, drawn as separate terminal states. Withdraw, admin-reject and expiry edges that apply to many states are shown as notes; the table in §3.2 is the source of truth.

```mermaid
stateDiagram-v2
  direction TB
  state "Closed (Matched)" as ClosedMatched
  state "Closed (Withdrawn)" as ClosedWithdrawn
  state "Closed (Expired)" as ClosedExpired
  state "Closed (Rejected)" as ClosedRejected

  [*] --> Submitted: T01 member submits Stage 1
  Submitted --> DeskCallPending: T02 system, checks done
  DeskCallPending --> DeskCallPending: T03 no answer or busy, attempts++
  DeskCallPending --> Called: T04 reached
  DeskCallPending --> ClosedExpired: T05 max attempts reached
  DeskCallPending --> ClosedRejected: T06 wrong number
  Called --> ConsentVerified: T07 checklist complete
  Called --> DeskCallPending: T08 follow-up needed
  Called --> ClosedWithdrawn: T09 declined
  Called --> ClosedRejected: T10 ineligible
  ConsentVerified --> PaymentPending: T11 plan explained
  PaymentPending --> PaymentConfirmed: T12 verified ledger entry
  PaymentPending --> ClosedExpired: T13 no payment within window
  PaymentConfirmed --> Approved: T14 desk approves
  PaymentConfirmed --> ClosedRejected: T15 rejected, refund due
  Approved --> Stage2Open: T16 Stage 2 requested
  Stage2Open --> Stage2Received: T17 member submits biodata
  Stage2Received --> UnderReview: T18 reviewer picks up
  UnderReview --> Stage2Open: T19 changes requested
  UnderReview --> Active: T20 all guards pass
  UnderReview --> ClosedRejected: T21 rejected
  Active --> MatchSuggested: T22 suggestion sent
  MatchSuggested --> Active: T23 no open suggestions
  MatchSuggested --> MemberInterested: T24 member interested
  MemberInterested --> CounterpartyFlagged: T25 system flags B
  CounterpartyFlagged --> MatchSuggested: T26 B declined or A withdrew
  CounterpartyFlagged --> BothConsented: T27 both consents recorded
  BothConsented --> MeetingScheduled: T28 meeting booked
  BothConsented --> MatchSuggested: T29 a party withdrew
  MeetingScheduled --> ClosedMatched: T31 both proceed
  MeetingScheduled --> MatchSuggested: T32 not proceeding
  ClosedMatched --> [*]
  ClosedWithdrawn --> [*]
  ClosedExpired --> [*]
  ClosedRejected --> [*]

  note right of Active
    T33 member withdraw from any open state
    T34 membership expiry after PaymentConfirmed
    T35 inactivity expiry before payment
    T36 admin reject from any open state
  end note
```

### 3.2 Transition table

Every transition runs in **one DB transaction** that (1) re-reads the case row and checks `version` (optimistic concurrency), (2) checks the actor's permission, (3) evaluates the guards, (4) updates `case.state` and `version`, (5) inserts a `case_transition` row (from, to, actor, reason code, notes) and an `audit_log` row, and (6) enqueues any notifications. Any other (from, to) pair is **rejected**, and a test enumerates the full state × state matrix.

"Open states" means every state except the four Closed outcomes. Fallback transitions marked "→ MatchSuggested/Active" go to MatchSuggested if the case still has sent suggestions waiting for a response, otherwise to Active (the guard decides; both edges are allowed).

| ID | From → To | Trigger | Allowed actor | Guards | Side effects |
|---|---|---|---|---|---|
| T01 | ∅ → Submitted | Stage 1 submit | Member (owner) | Phone-verified account; Zod-valid; age ≥ minimum; declarations; no open case for this profile | Case + ref created; `request_received` notification |
| T02 | Submitted → DeskCallPending | Automatic | System | Duplicate and risk checks recorded (flags never block) | `sla_due_at` set; queue entry |
| T03 | DeskCallPending → DeskCallPending | Call outcome no_answer / busy / switched_off | Desk (A), Admin | attempts < max (setting, default 5) | `call_attempts`++; `next_callback_at` from backoff schedule; `missed_call` notification |
| T04 | DeskCallPending → Called | Call outcome reached | Desk (A), Admin | Call log row exists | — |
| T05 | DeskCallPending → Closed(Expired) | Final attempt failed | Desk (A), Admin, System | attempts ≥ max **and** no open callback request | `case_closed` notification |
| T06 | DeskCallPending → Closed(Rejected) | wrong_number | Desk (A), Admin | Call log with outcome wrong_number | Risk flag on account |
| T07 | Called → ConsentVerified | Checklist complete | Desk (A), Admin | All checklist items true; consent_record(listing, given_by=subject, granted) exists with `called_different_number` recorded; age re-check (self-declared); no `lawyer_review_required` flag | If subject-consent call used the same number as the submitter's (`called_different_number = 0`), automatically flag the case for desk-lead review (`same_number_consent` risk flag + alert) |
| T08 | Called → DeskCallPending | Follow-up needed (e.g. subject not available) | Desk (A), Admin | Callback time set | — |
| T09 | Called → Closed(Withdrawn) | Declined on call | Desk (A), Admin | Reason | `case_closed` |
| T10 | Called → Closed(Rejected) | Ineligible (age, no subject consent, other) | Desk (A), Admin | Reason code | `case_closed` |
| T11 | ConsentVerified → PaymentPending | Plan selected, offsite process explained | Desk (A), Admin | Active plan chosen; checklist item "offsite payment explained" true | — |
| T12 | PaymentPending → PaymentConfirmed | Ledger entry verified | Accounts, Admin (the verifier) | Ledger entry for this case `status=verified`, `verified_by ≠ recorded_by`, amount equals plan price **or** an admin override reason is recorded | — |
| T13 | PaymentPending → Closed(Expired) | No payment within window (setting, proposed 30 days) | System | No recorded entry | `case_closed` |
| T14 | PaymentConfirmed → Approved | Approve | Desk (A), Admin (OI-38) | Verified payment; listing consent present | — |
| T15 | PaymentConfirmed → Closed(Rejected) | Reject after payment | Admin | Reason; creates a "refund due" alert for Accounts | `case_closed` |
| T16 | Approved → Stage2Open | Request Stage 2 | Desk (A), Admin | — | `stage2_open` notification; `stage2_opened_at` |
| T17 | Stage2Open → Stage2Received | Biodata submit | Member (owner) | Required sections valid; ≥ min photos uploaded; category consents for every sensitive group provided; upload declarations | Staff alert |
| T18 | Stage2Received → UnderReview | Pick up | Matchmaker (self-assign), Admin | — | — |
| T19 | UnderReview → Stage2Open | Request changes | Matchmaker (A), Admin | Reason (staff-only) | `changes_requested` (no details) |
| T20 | UnderReview → Active | Activate | Matchmaker (A), Admin | Listing consent by subject; category consents; ≥ min **approved** photos; all documents AV-clean and moderated; no confirmed duplicate; age re-check; not expired | `is_matchable=1`; `activated_at`; `membership_expires_at` (A7); `profile_active` |
| T21 | UnderReview → Closed(Rejected) | Reject | Matchmaker (A), Admin | Reason; refund-due alert | `case_closed` |
| T22 | Active → MatchSuggested | First suggestion sent | Matchmaker (A), Admin | Suggestion `approved` by staff | `new_suggestion` |
| T23 | MatchSuggested → Active | Last open suggestion resolved | System | No suggestion in `sent` state | — |
| T24 | MatchSuggested → MemberInterested | Member taps "Interested" | Member (owner) | Suggestion belongs to the case, `sent` | — |
| T25 | MemberInterested → CounterpartyFlagged | Automatic | System | Introduction created; B's case is open and matchable | Desk alert; **B's case is not changed** |
| T26 | CounterpartyFlagged → MatchSuggested/Active | B declines, B unreachable, or A withdraws interest | Desk (A), Matchmaker (A), Member (withdraw, before B is contacted) | Introduction closed with reason | `desk_will_call` (A) |
| T27 | CounterpartyFlagged → BothConsented | Both share-consents recorded | Desk (A), Matchmaker (A), Admin | consent_record(share_details, scope=introduction) granted **by subject A and by subject B**; B under the A4 cap | **Counterparty edge T27b** applies to B's case at the same time |
| T27b | Active / MatchSuggested / MemberInterested / CounterpartyFlagged → BothConsented (B's case) | Same event as T27 | Same | Same | Both sides receive `desk_will_call` |
| T28 | BothConsented → MeetingScheduled | Meeting booked | Desk (A), Matchmaker (A), Admin | Meeting row `scheduled` | Applies to both cases |
| T29 | BothConsented → MatchSuggested/Active | A party withdraws consent | Desk (A), Matchmaker (A), Admin | Withdrawal consent record | Applies to both cases |
| T30 | MeetingScheduled → MeetingScheduled | Reschedule | Desk (A), Matchmaker (A), Admin | Meeting row updated | Logged as a meeting event, not a state change |
| T31 | MeetingScheduled → Closed(Matched) | Both parties confirm they will proceed | Desk (A), Matchmaker (A), Admin | Meeting outcome `proceeding` recorded for both | Both cases close; every other open suggestion/introduction of both is withdrawn |
| T32 | MeetingScheduled → MatchSuggested/Active | Not proceeding | Desk (A), Matchmaker (A), Admin | Outcome recorded | Applies to both cases |
| T33 | any open → Closed(Withdrawn) | Member withdraws (or staff on member's request) | Member (owner); Desk/Matchmaker (A); Admin | Confirmation modal (member); reason (staff) | `is_matchable=0`; open introductions closed; counterparties are told by the desk only |
| T34 | PaymentConfirmed…MeetingScheduled → Closed(Expired) | `membership_expires_at` passed | System | — | `case_closed` |
| T35 | Submitted / DeskCallPending / Called / ConsentVerified → Closed(Expired) | Inactivity window (setting) | System | — | `case_closed` |
| T36 | any open → Closed(Rejected) | Fraud, abuse or legal | Admin | Reason; refund-due alert if paid | `case_closed` |

**Not states (flags on the case):** `paused_at` (excluded from matching, A6), `lawyer_review_required`, `risk_flag` (via the `risk_flag` table), `overdue` (computed from `next_callback_at` / `sla_due_at`).

### 3.3 Desk SLAs (settings; values are proposals, OI-16)

| SLA | Proposed default | Highlight |
|---|---|---|
| First call attempt after DeskCallPending | 4 business hours | Amber at 75%, red when overdue |
| Callback backoff after no answer | +2 h, +next business morning, +next business afternoon, +2 business days, final | Attempt counter shown (e.g. "3/5") |
| Member call-back request | Inside the requested window | Red when the window has passed |
| Counterparty contact after T25 | 1 business day | Red when overdue |
| Stage 2 review after T17 | 2 business days | |
| Ledger verification after record | 1 business day | Shown to Accounts |

---

## 4. Introduction sub-machine (one per A–B pair)

The case state shows how far a member has progressed overall. The introduction row is the source of truth for each pair.

```mermaid
stateDiagram-v2
  state "Suggestion proposed (staff only)" as Proposed
  state "Suggestion sent to A" as Sent
  state "Passed by A" as Passed
  state "Counterparty flagged" as Flagged
  state "B contacted by desk" as BContacted
  state "B declined" as BDeclined
  state "Both consented" as Consented
  state "Details shared by desk" as Shared
  state "Meeting scheduled" as Meeting
  state "Closed" as IClosed

  [*] --> Proposed: system ranks
  Proposed --> Sent: matchmaker approves
  Proposed --> IClosed: matchmaker discards
  Sent --> Passed: A not interested
  Sent --> Flagged: A interested
  Sent --> IClosed: expired or withdrawn
  Flagged --> BContacted: desk calls B
  Flagged --> IClosed: A withdraws before contact
  BContacted --> BDeclined: B not interested
  BContacted --> Consented: share consents of A and B recorded
  Consented --> Shared: desk shares details by phone
  Shared --> Meeting: meeting booked
  Meeting --> Meeting: rescheduled
  Meeting --> IClosed: outcome recorded
  Passed --> [*]
  BDeclined --> [*]
  IClosed --> [*]
```

**Identity rule:** until the pair reaches `Consented`, A's dashboard shows only B's non-identifying summary (PRD FR-063), with no name, photo, contact, employer or exact address, and the same applies in reverse. `details_shared_at` cannot be set unless both share-consent records exist; this is enforced in the DAL and by a DB trigger.

---

## 5. Desk verification call

```mermaid
sequenceDiagram
  actor D as Desk staff
  participant UI as Desk UI
  participant DAL as DAL
  participant DB as SQLite
  actor S as Submitter / Subject

  D->>UI: Open queue (overdue first)
  UI->>DAL: cases.listDeskQueue(principal)
  D->>UI: Self-assign case
  UI->>DAL: cases.assign(principal, caseId)
  Note over UI,DAL: Phone reveal is now allowed and is audit-logged
  D->>S: tel: call to registered number
  alt No answer
    D->>UI: Log attempt (no_answer)
    UI->>DAL: calls.log + transition T03
  else Reached
    D->>UI: Log attempt (reached), recording notice and consent flags
    UI->>DAL: calls.log + transition T04
    D->>S: Explain service, confirm details, speak with subject
    S-->>D: Subject confirms they know and consent
    D->>UI: Record consent (given_by=subject, method=phone_call, call ref, called_different_number)
    UI->>DAL: consents.record (not optimistic; flags for desk-lead review if same number)
    D->>UI: Tick checklist items, then Verify
    UI->>DAL: transition T07 (guards: checklist + consent + age)
    D->>S: Explain plans and offsite payment process
    D->>UI: Select plan
    UI->>DAL: transition T11
  end
```

---

## 6. Offsite payment record with two-person verification

```mermaid
sequenceDiagram
  actor M as Member
  actor A1 as Accounts staff 1
  actor A2 as Accounts staff 2 / Admin
  participant L as ManualOffsiteLedger
  participant SM as State machine

  Note over M: Pays offsite using details shared on the desk call only
  M-->>A1: Payment arrives offsite (bank / UPI / cash)
  A1->>A1: Checks bank statement or receipt outside the system
  A1->>L: recordReceipt(case, plan, amount, mode, UTR, date)
  L-->>A1: Entry status=recorded, receipt no. reserved
  A2->>A2: Independently checks the statement outside the system
  A2->>L: verifyReceipt(entryId)
  L->>L: Guard verified_by != recorded_by
  L-->>A2: Entry status=verified
  L->>SM: transition T12 PaymentPending to PaymentConfirmed (actor A2)
```

No payer bank account numbers, UPI IDs, card data or screenshots are captured at any step.

---

## 7. Match, interest and introduction

```mermaid
sequenceDiagram
  actor MM as Matchmaker
  participant SYS as System
  actor A as Member A
  actor D as Desk
  actor B as Member B

  MM->>SYS: Rank candidates for A's case
  SYS-->>MM: Top candidates with score breakdown
  MM->>SYS: Approve suggestion A to B
  SYS->>A: Notification "there is an update, please log in" (no details)
  A->>SYS: Interested (non-identifying summary only)
  SYS->>SYS: T24, T25 introduction created, B flagged
  SYS->>D: Desk alert: contact B
  SYS->>A: "Our registration desk will call you"
  D->>B: Call: describe A (non-identifying), ask about interest
  alt B not interested
    D->>SYS: Record B declined, T26 for A
  else B interested
    D->>SYS: Record B share-consent (call ref)
    D->>A: Call: confirm A's share-consent
    D->>SYS: Record A share-consent, T27 and T27b
    D->>A: Share agreed details by phone
    D->>B: Share agreed details by phone
    D->>SYS: Schedule meeting, T28
  end
```

---

## 8. Staff authentication

```mermaid
sequenceDiagram
  actor S as Staff
  participant CA as Cloudflare Access
  participant APP as App (desk host)
  participant DB as SQLite

  S->>CA: desk.lifepartner24.com
  CA->>S: Access login (email OTP / IdP), policy check
  CA->>APP: Request + Cf-Access-Jwt-Assertion
  APP->>APP: Verify Access JWT (JWKS, aud, exp)
  S->>APP: Username + password
  APP->>DB: Lookup, Argon2id verify, lockout check (generic errors)
  APP->>S: TOTP prompt (pre-MFA session, 5 min)
  S->>APP: TOTP code or recovery code
  APP->>DB: Verify, replay-check last step, rotate session to full staff session
  APP->>DB: Audit staff.login; after-hours alert if outside office hours
```

First run: if no staff exists, `/desk/setup` accepts a one-time setup token printed by `scripts/first-run-admin` on the host console. It forces a strong, non-breached password and TOTP enrolment, then disables itself.

---

## 9. Deletion, correction and retention

```mermaid
flowchart TD
  R["Member: request deletion / correction / export"] --> C{"Confirmation modal + typed confirm"}
  C --> Q["deletion_request row: requested"]
  Q --> W{"Type?"}
  W -- export --> X["Worker builds JSON + files archive, encrypted, 24h signed link"]
  W -- correction --> K["Desk calls, verifies, edits via DAL, age re-check"]
  W -- delete --> H{"Legal hold? (open dispute, statutory finance records)"}
  H -- no --> D1["Close open case T33, purge profile, biodata, photos, docs, drafts"]
  H -- yes --> D2["Purge everything except held records; record reason"]
  D1 --> A["Audit log + confirmation notification (no PII)"]
  D2 --> A
  RJ["Daily retention preview job"] --> P["Preview list for admin"]
  P --> E{"Admin executes within 24h?"}
  E -- yes --> D3["Execute purge, write retention_run report"]
  E -- no --> P
```
