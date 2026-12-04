# Lifepartner24: Open Items

Last updated: 2026-12-03 (end of Phase 1).
Legend: **LC** = launch-critical (the site cannot go live until resolved) · **Blocks** = earliest phase that needs the answer · Owner: who must answer (Owner = business owner, Lawyer, CA, Operator = the person directing this build).

Nothing below has been guessed into the product. Where a default is proposed, it is clearly marked as a proposal and can be changed in settings or docs.

## A. Business facts

| ID | Item | LC | Blocks | Owner | Proposal / note |
|---|---|---|---|---|---|
| OI-01 | TODO: Membership plans: names, prices, validity, inclusions | LC | 3A (ledger needs plans), 3B (Plans page) | Owner | Without plans, the ledger has nothing to price against and the Plans page stays hidden |
| OI-02 | TODO: Are prices shown publicly? | LC | 3B | Owner | If not, the Plans page is omitted and the desk explains plans on the call |
| OI-03 | TODO: Staff roster and roles (Desk, Matchmaker, Accounts, Admin), where each works (office/home), office hours | LC | 2 (Access policy), 3A | Owner | Needed for Cloudflare Access policy, after-hours alerts, and the two-person rule (needs at least 2 people able to verify payments) |
| OI-04 | TODO: Legal business name shown to members (for the fraud notice: "Pay only to the account in the name of …") | LC | 3B | Owner | **No account numbers, UPI IDs, QR codes or payment links will ever appear on the site** |
| OI-05 | TODO: Domain email (e.g. info@lifepartner24.com) to replace Lifepartner24.com@gmail.com | LC | 2 (email provider setup) | Owner | Transactional mail must come from the domain with SPF, DKIM and DMARC |
| OI-06 | TODO: Business registration and GSTIN; GST invoice format and rates; HSN/SAC code | LC | 3A (invoices) | Owner + CA | Invoice generation is disabled until supplied |
| OI-07 | TODO: Grievance officer name, designation, contact, and the grievance process timelines | LC | 3B | Owner + Lawyer | Required under the IT Rules for intermediaries; lawyer to confirm applicability and timelines |
| OI-08 | TODO: Social media links | — | 3B | Owner | Omitted until supplied |
| OI-12 | TODO: WhatsApp number for the floating chat button (is either listed phone on WhatsApp?) | — | 3B | Owner | Button hidden until confirmed |
| OI-13 | TODO: Event Management: event types offered, service area, and who handles enquiries | — | 3B | Owner | Free-text "type of function" until a list is supplied |
| OI-18 | TODO: Refund and cancellation rules for the service fee | LC | 3B (policy page), 3A (refund records) | Owner + Lawyer | Refunds are processed offsite and recorded in the ledger |
| OI-20 | TODO: Real About-us content (history, founders, office photos with consent) | — | 3B | Owner | Section hidden until supplied |
| OI-22 | TODO: Real FAQ content; real, consented success stories | — | 3B | Owner | Sections hidden until supplied; stories need documented consent of both people |

## B. Policy decisions

| ID | Item | LC | Blocks | Owner | Proposal |
|---|---|---|---|---|---|
| OI-14 | TODO: Languages: confirm English at launch; Telugu and/or Hindi? Who translates? | — | 2 (i18n structure) | Owner | English at launch, i18n-ready; human translation only |
| OI-15 | TODO: Minimum ages | LC | 3A | Owner + Lawyer | 18 women / 21 men (current Prohibition of Child Marriage Act thresholds; lawyer to confirm). Stored as settings |
| OI-16 | TODO: Desk SLA values ("we will call you within X") and business hours | LC | 3A | Owner | See APP_FLOW §3.3 (first call within 4 business hours, max 5 attempts, etc.) |
| OI-17 | TODO: Retention periods | LC | 3A | Owner + Lawyer + CA | Drafts 90 days; closed case 1 year; financial records per statutory period; audit 3 years. See PRD §9 |
| OI-19 | TODO: Caste, sub-caste and denomination lists; education and occupation lists | LC | 3B | Owner | Phase 2 seeds a starter list **for owner review** plus "Other (please specify)" |
| OI-21 | TODO: Analytics choice | — | 4 | Owner | First-party cookieless page counter, loaded only after consent. GA only after consent if the owner insists |
| OI-29 | TODO: Are desk calls recorded? On what phone/system? | LC | 3A | Owner + Lawyer | System stores only notice/consent flags, never recordings |
| OI-31 | TODO: Should a subject (e.g. a son registered by a parent) also get their own login? | — | 3B | Owner | Not at launch; the subject's consent is taken by the desk on a call |
| OI-32 | TODO: Gender options and matching rule | — | 3A | Owner | Male/Female, opposite-gender matching (A2) |
| OI-33 | TODO: OTP limits and final production daily SMS budget (in ₹ or messages) | LC | 2 | Owner | 5/h and 10/day per number; implemented via configurable env var (`SMS_DAILY_BUDGET`) with a conservative default (recorded in DECISIONS.md); owner to confirm production cap |
| OI-34 | TODO: Photo count and file limits | — | 3A | Owner | Min 2, max 6 photos; 10 MB input; PDF 5 MB / 10 pages |
| OI-35 | TODO: Suggestion visibility: may a member see the other person's photo before pair-specific consent? | — | 3A | Owner + Lawyer | No: non-identifying summary only until both consent (strictest reading of the brief) |
| OI-36 | TODO: Should Registration Desk be granted full Stage 2 views (P06), or Matchmakers be granted phone reveal (P07)? | — | 3A | Owner | Default set to least privilege in PRD (Desk = ✗ on P06; Matchmaker = ✗ on P07). Kept as owner options if workflow requires |
| OI-37 | TODO: May Registration Desk staff **record** ledger entries (e.g. cash received at the office)? | — | 3A | Owner | Proposed no (Accounts/Admin only); verification is always by a second person |
| OI-38 | TODO: Who approves a case after payment: Desk or Admin only? | — | 3A | Owner | Desk (assigned) + Admin |
| OI-39 | TODO: Separate Event Management staff role? | — | 3A | Owner | Desk + Admin handle enquiries |
| OI-40 | TODO: Parallel introductions cap | — | 3A | Owner | At most one pair in BothConsented/MeetingScheduled per profile at a time |
| OI-41 | TODO: Does pausing a profile extend membership validity? | — | 3A | Owner | No |
| OI-42 | TODO: When does membership validity start: payment date or activation? | LC | 3A | Owner | Activation (T20) |
| OI-43 | TODO: Is an AI bio-writing helper wanted at all? | — | 3B | Owner | Off at launch; if enabled, only non-sensitive text with explicit consent, token and spend caps |
| OI-45 | TODO: Should manglik/dosham compatibility affect the match score? | — | 3A | Owner | Shown as information to the matchmaker only, not scored |
| OI-46 | TODO: Marital status options | — | 3A | Owner | Never married, divorced, widowed, awaiting divorce, annulled |
| OI-47 | TODO: Any ID document verification (Aadhaar/PAN)? | — | 3A | Owner + Lawyer | Not collected. Aadhaar handling carries heavy legal restrictions |
| OI-49 | TODO: Expected volume (new registrations per month, staff count) | — | 2 | Owner | Used to size the hardware and decide when to migrate to a managed DB |
| OI-51 | TODO: Renewal process when membership expires | — | 3A | Owner | New case for the same profile; Stage 1 prefilled |

## C. Legal (all legal text is a draft requiring professional review)

| ID | Item | LC | Blocks | Owner | Note |
|---|---|---|---|---|---|
| OI-23 | TODO: Lawyer review: DPDP Act 2023 + DPDP Rules (verify which provisions are in force at launch), IT Act/IT Rules 2021 intermediary obligations, MeitY guidance on matrimonial websites, consumer protection (no dark patterns), call recording, privacy policy, terms, refund policy, cookie policy | LC | 3B drafts, launch | Lawyer | Drafts are produced in 3B and clearly marked "draft for legal review" |
| OI-30 | TODO: Handling when a guardian registers a person who cannot consent for themselves | LC | 3A | Lawyer | Such cases are flagged `lawyer_review_required` and blocked from ConsentVerified |
| OI-50 | TODO: Breach-response plan contacts (who notifies the Data Protection Board and affected people, and how fast) | LC | 3B | Owner + Lawyer | Template drafted in SECURITY.md (Phase 2) |
| OI-52 | TODO: Pen test by an independent party before launch | LC | 5 | Owner | Recommended; not replaceable by internal tests |

## D. Third parties and infrastructure

| ID | Item | LC | Blocks | Owner | Note |
|---|---|---|---|---|---|
| OI-09 | TODO: Transactional email provider on the domain | LC | 2 | Owner | Candidates: Amazon SES (Mumbai), Zoho ZeptoMail, Postmark, Resend |
| OI-10 | TODO: SMS provider + **DLT registration** (entity registration on an operator DLT portal, 6-char sender header, OTP and service templates approved) | LC | 2 (integration), launch | Owner | Candidates: MSG91, Gupshup, Kaleyra, Twilio. DLT approval takes time and needs business documents; start now |
| OI-11 | TODO: WhatsApp notifications (optional) via the official WhatsApp Business Platform only; needs Meta business verification and template approval | — | 3B | Owner | Off until approved |
| OI-24 | TODO: Host machine confirmation: dev/current machine is **Windows 11 Home Single Language (10.0.26300)** (verified in Step 0), which lacks BitLocker management; confirm production host OS (Windows Pro/Enterprise for BitLocker, or VeraCrypt volume on Windows Home), CPU/RAM/SSD, backup drive, physical access | LC | 2 | Owner | Windows Home lacks full BitLocker controls; document VeraCrypt auto-mount or upgrade to Windows Pro before launch |
| OI-25 | TODO: Cloudflare account; domain DNS moved to Cloudflare (registrar access); plan level; staff Access email allowlist | LC | 2 | Owner | Access identity method decided: **one-time PIN by staff email** (DECISIONS.md). Free plan covers Tunnel, WAF managed rules (limited), Turnstile, and Access up to 50 users; verify current plan limits at setup |
| OI-26 | TODO: Off-machine encrypted backup target | LC | 2 | Owner | Options: (a) rotated encrypted USB drive kept at another location; (b) client-side-encrypted copy to object storage (provider sees only ciphertext). Confirm (b) is acceptable under "all data on the desktop" |
| OI-27 | TODO: UPS for desktop and router; ISP; static IP not needed | LC | 2 | Owner | Runbook covers power-loss behaviour |
| OI-48 | TODO: Staff devices: company-managed or personal? | — | 2 | Owner | Affects Access device-posture rules and the home-working risk |

## E. Environment issues found in this session

| ID | Item | LC | Blocks | Owner | Note |
|---|---|---|---|---|---|
| OI-28 | TODO: Banner copied to `assets/source/Lifepartner.jpg` (93,361 bytes) and traced to clean SVG + light/dark variants + favicon; obtain vector original from designer if available | — | Launch polish | Operator | Traced from raster JPEG; stray smudge excluded; never use full banner as header image |
| OI-53 | Resolved (workaround): User executes commands in VS Code PowerShell (`Node v22.16.0`, `Git 2.50.1.windows.1`, `npm 10.9.2`) and pastes outputs; SQLCipher build proof passed (`SQLite 3.54.1`) | — | — | Operator | Agent built-in `run_command` remains disabled by local host policy |

## Resolved

| ID | Resolution | Recorded in |
|---|---|---|
| OI-44 | Approved **Option A**: nonce-based CSP everywhere (`strict-dynamic`), rendering public pages dynamically instead of SSG/ISR; Option B (hash/SRI for public pages) kept as fallback if mobile Lighthouse Performance drops below 90 | [DECISIONS.md](DECISIONS.md), [TRD.md](TRD.md) |
