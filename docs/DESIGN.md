# Lifepartner24: Design System (`DESIGN.md`)

| Field | Value |
|---|---|
| Status | Phase 2 baseline |
| Aesthetic Direction | Refined Minimalism with Soft Depth |
| Last updated | 2026-12-04 |

---

## 1. Visual Philosophy

Lifepartner24 serves Indian families making high-trust life decisions, most arriving on mobile phones. The visual language avoids marketplace clutter, loud wedding templates, purple-blue gradients, glassmorphism, neon highlights, and generic icon-row cards. Instead it uses generous whitespace, calm ivory paper surfaces, deep navy ink, crisp editorial typography, and warm gold reserved as the single deliberate accent.

---

## 2. Color Tokens (WCAG 2.2 AA Compliant)

> **Brand rule:** Deep navy as ink, warm gold as the single accent, ivory surfaces. **Crimson and magenta appear ONLY inside the Lifepartner24 logo mark.** Never recolor the logo, and never use crimson/magenta for UI buttons, badges, or backgrounds.

### Light Mode (Default)

| Token | Hex | Usage | Contrast vs `--bg-surface` (`#FAF7F0`) |
|---|---|---|---|
| `--bg-canvas` | `#F5EFE2` | Page background (warm ivory) | — |
| `--bg-surface` | `#FAF7F0` | Card & modal surface (elevated ivory) | — |
| `--bg-surface-subtle` | `#EFE7D6` | Muted containers, table headers | — |
| `--ink-primary` | `#101E36` | Primary headings & body text (deep navy) | 15.1:1 (AAA) |
| `--ink-secondary` | `#344563` | Supporting copy, form labels | 9.0:1 (AAA) |
| `--ink-muted` | `#55647D` | Captions, helper text, metadata | 5.7:1 (AA) |
| `--accent-gold` | `#B88924` | Primary interactive focus, borders, rules, primary CTA fill (with `#FFFFFF` or `#101E36` high-contrast pairing — see note) | 3.1:1 large/UI; use `#8F6813` for small text (5.0:1 AA) |
| `--accent-gold-soft` | `#F3E7C9` | Subtle callout / timeline highlight surface | — |
| `--accent-navy-cta` | `#101E36` | Primary CTA button background with `#FAF7F0` text + `#D4AF37` hairline/focus | 15.1:1 (AAA) |
| `--border-subtle` | `#DDD4C2` | Hairline borders | — |
| `--status-success` | `#166534` | Verified / active states | 6.8:1 (AA) |
| `--status-warning` | `#92400E` | SLA amber / offsite payment notice | 7.1:1 (AA) |
| `--status-danger` | `#991B1B` | Validation errors, SLA overdue (distinct from logo crimson) | 7.9:1 (AA) |

### Dark Mode

| Token | Hex | Usage | Contrast vs `--bg-surface` (`#142138`) |
|---|---|---|---|
| `--bg-canvas` | `#0B1322` | Deep navy night canvas | — |
| `--bg-surface` | `#142138` | Card & modal surface | — |
| `--bg-surface-subtle` | `#1C2C49` | Muted containers | — |
| `--ink-primary` | `#F5EFE2` | Warm ivory text | 13.5:1 (AAA) |
| `--ink-secondary` | `#CBD5E1` | Secondary copy | 10.6:1 (AAA) |
| `--ink-muted` | `#94A3B8` | Helper text | 5.8:1 (AA) |
| `--accent-gold` | `#D8AE48` | Single warm gold accent | 7.8:1 (AAA) |
| `--border-subtle` | `#273A5C` | Hairline borders | — |

---

## 3. Typography (Self-Hosted Only — Zero External Font CDNs)

All font files are self-hosted inside the Next.js bundle (`@fontsource` or local WOFF2 files in `public/fonts/`) to satisfy strict CSP and data-privacy goals.

- **Display Serif:** `Cormorant Garamond` (weights 500, 600, 700) — editorial headings (`h1`, `h2`, section titles), giving classic dignity without ornate script clichés.
- **UI & Body Sans:** `Plus Jakarta Sans` (weights 400, 500, 600, 700) — clear legibility on mobile screens for forms, timelines, and staff queues.
- **Indic Script Fallback Stack (prepared for `OI-14` Telugu/Hindi):** `"Plus Jakarta Sans", "Noto Sans Telugu", "Noto Sans Devanagari", system-ui, sans-serif` (Telugu/Devanagari subsets loaded only when those locales are enabled).

### Type Scale (Fluid / Clamp)

| Role | Size | Line Height | Tracking |
|---|---|---|---|
| Display Hero (`h1`) | `clamp(2rem, 4vw, 3.25rem)` | `1.12` | `-0.02em` |
| Section Heading (`h2`) | `clamp(1.5rem, 2.5vw, 2.25rem)` | `1.2` | `-0.015em` |
| Card Heading (`h3`) | `1.25rem` (`20px`) | `1.3` | `-0.01em` |
| Body | `1rem` (`16px`) | `1.6` | `0` |
| Small / Label | `0.875rem` (`14px`) | `1.45` | `0` |
| Caption / Badge | `0.75rem` (`12px`) | `1.4` | `+0.02em` |

---

## 4. Spacing, Radii & Elevation

- **Base grid:** `4px` micro-step, `8px` primary rhythm (`4, 8, 12, 16, 24, 32, 48, 64, 96px`).
- **Radii:** `--radius-sm: 6px` (inputs, tags), `--radius-md: 12px` (cards), `--radius-lg: 18px` (modals, hero panels), `--radius-full: 9999px` (pills, tap-to-call button).
- **Soft Depth Shadows (key surfaces only):**
  - `--shadow-card`: `0 1px 2px rgba(16, 30, 54, 0.05), 0 8px 24px -8px rgba(16, 30, 54, 0.08)`
  - `--shadow-elevated`: `0 4px 12px rgba(16, 30, 54, 0.08), 0 20px 40px -12px rgba(16, 30, 54, 0.14)`

---

## 5. Iconography & Brand Mark

- **Icon library:** `lucide-react` exclusively across all UI controls (never emoji as UI icons).
- **Logo:** Traced SVG from `assets/source/Lifepartner.jpg` containing only the circular couple mark, intertwined gold rings, and magenta arc with two crimson dots (light and dark background variants + favicon). Stray background smudges near the source phone number are excluded.

---

## 6. Motion & Loaders

### Motion Tokens (`motion`, transform & opacity only)
- `--ease-calm`: `cubic-bezier(0.22, 1, 0.36, 1)`
- `--duration-fast`: `160ms` (button press, focus, dropdown)
- `--duration-base`: `320ms` (card reveal, modal enter)
- `--duration-slow`: `540ms` (staggered hero headline reveal)
- Ambient grain/gradient canvas pauses on `document.hidden` and disables completely under `prefers-reduced-motion: reduce`.
- Every animated element respects `prefers-reduced-motion: reduce`.

### Documented Loaders (7 Required Patterns)

| Loader | Where Used | Behavior |
|---|---|---|
| **Spinner** | Small inline status checks (e.g., Turnstile/token verification) | `16px–20px` Lucide `Loader2` (`animate-spin`) |
| **Skeleton** | Staff queues, case lists, member profile cards, suggestion cards | Layout-matched shimmerless/subtle pulse blocks preventing CLS (`< 0.1`) |
| **Top route progress bar** | App Router navigation transitions | Thin warm-gold (`2px`) top bar |
| **Upload progress bar** | Stage 2 photo & biodata PDF XHR uploads | Percentage bar with cancel/retry state |
| **Pulsing loader** | Live SLA / waiting-for-OTP resend countdown indicator | Subtle opacity pulse (`0.4 → 1.0`) |
| **Inline button loader** | Every form submit (OTP send/verify, intake, contact, ledger record) | Disables button immediately to prevent double submit |
| **Full-screen loader** | First-load hydration gate only if needed (`< 1s` max) | Ivory backdrop with brand mark; never blocks SSR content |
| **Pull-to-refresh** | Mobile member dashboard & staff mobile queue lists | Touch-drag threshold indicator |
| **Infinite scroll sentinel + skeleton rows** | Staff keyset-paginated queues (`/desk/queue`, ledger, audit viewer) | `IntersectionObserver` sentinel rendering skeleton rows while fetching next cursor |

---

## 7. Explicit Exclusions (Banned Patterns)

- No purple-blue gradients, no stock couple photography, no fake testimonials/counts, no generic 3-icon marketing rows, no lorem ipsum, no `"Welcome to our website"`.
- No public member search or payment UI anywhere.
