# Lifepartner24: UI & UX Specification (`UIUX.md`)

| Field | Value |
|---|---|
| Status | Phase 2 baseline |
| Last updated | 2026-12-04 |
| Related | [DESIGN.md](DESIGN.md), [PRD.md](PRD.md), [APP_FLOW.md](APP_FLOW.md) |

---

## 1. Layout & Breakpoints

Mobile-first design tested at **320px, 375px, 768px, 1024px, and 1440px** with **zero horizontal overflow** (`overflow-x` clean on every route).

- **Public container:** max-width `1120px`, horizontal padding `16px` mobile / `24px` tablet / `32px` desktop.
- **Member portal container:** max-width `960px`, single-column mobile cards expanding cleanly on desktop.
- **Staff desk container:** max-width `1360px` on `desk.lifepartner24.com`, persistent watermark overlay (`staff display name + ISO timestamp`) on full-profile views.

---

## 2. Navigation, Header & Footer Rules

### Public Header (`www`)
1. **Skip-to-content link:** first focusable element, visible on keyboard focus.
2. **Logo mark:** clickable SVG linking to `/`. Never uses the full banner image.
3. **Desktop navigation:** only links to routes that have real content (`/` Home, `/how-it-works` How it works, `/event-management` Event Management, `/contact` Contact, `/login` Member Login). Hidden pages (`/about`, `/plans`, `/faq`, `/success-stories`) are omitted from nav until owner supplies real content (`FR-002`).
4. **Customer care / desk phone numbers:** `+91 92914 56431` and `+91 78010 13853` as `tel:+919291456431` and `tel:+917801013853` links in the top-right on desktop, plus copy-to-clipboard buttons.
5. **Dark-mode toggle:** accessible button persisted in cookie/preference (no flash of wrong theme).
6. **Mobile navigation + sticky tap-to-call bar:** clean full-height mobile drawer with keyboard focus trap, plus a sticky bottom tap-to-call button on mobile viewports (`< 768px`).

### Public Footer (`www`)
- Full business address: `1-9-1088/31/13, OU Road, Vidya Nagar, Hyderabad - 500 044`
- Phone `tel:` links + copy button; email `mailto:` (`Lifepartner24.com@gmail.com` until domain mailbox `OI-05` is supplied) + copy button.
- Legal business name & GSTIN placeholder (`OI-04`, `OI-06` — blocked until owner supplies before launch).
- Mandatory **Fraud Notice** verbatim (`FR-007`):
  > "Lifepartner24 will never ask for payment through this website, by link, or by QR code. Payment details are shared only by our registration desk on a call to the number you registered. Pay only to the account in the name of [legal business name]. Never share your OTP or password with anyone."
- Legal links (`/legal/privacy`, `/legal/terms`, `/legal/refunds`, `/legal/cookies`, `/legal/grievance`).
- Dynamic copyright year computed at runtime (`new Date().getFullYear()`).

### Cookie Banner (`FR-006`)
- Granular toggles: **Necessary** (always on) and **Analytics** (off by default).
- **"Reject"** button is equal in visual weight, size, and prominence to **"Accept"** (no dark patterns).
- Analytics script stays blocked until explicit consent is saved.

---

## 3. Forms, Validation & Feedback States

- Every form displays explicit **idle**, **submitting** (inline button loader blocking double submit), **validation error** (field-level + ARIA `aria-describedby` + `aria-invalid`), **server error** (generic message + request ID), and **success** states.
- **Stage 1 Intake:** step-by-step mobile progress bar, autosaved server drafts, optimistic save indicator, immediate client + server minimum-age enforcement (`FR-032`).
- **Destructive Actions:** pause profile, withdraw case, delete profile/account, void ledger entry, and retention execute all require a confirmation modal (deletions and retention execute additionally require typing a confirmation word).
- **Staff Login (`FR-094`):** password-visibility toggle button with accessible label, generic failure messages, and explicit lockout countdown notice when throttled.
- **Offsite Payment Ledger UI Warnings:** next to `transaction_ref`, `notes`, `void_reason`, and `amount_override_reason`, display a persistent inline warning: *"Never enter payer UPI IDs, bank account numbers, or card numbers. Enter UTR/bank receipt reference only."*

---

## 4. Accessibility (`WCAG 2.2 AA`)

- Semantic landmarks (`<header>`, `<nav>`, `<main id="main-content">`, `<footer>`).
- Strict heading hierarchy (`h1` once per page, no skipped levels).
- Visible `2px` warm-gold/navy focus ring (`:focus-visible`) on all interactive controls.
- Minimum `44×44px` touch targets on mobile buttons and links.
- Clean `axe` audits on every public, member, and staff route in Phase 5.
