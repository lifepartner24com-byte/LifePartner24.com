# Lifepartner24: Licenses & Attribution Inventory (`LICENSES.md`)

| Field | Value |
|---|---|
| Status | Phase 2 baseline inventory (from `package.json`) |
| Last updated | 2026-12-04 |

---

## 1. Runtime & Development Packages

| Package | Version | License | Notes |
|---|---|---|---|
| `next` | `16.5.0` | MIT | Web framework |
| `react`, `react-dom` | `19.3.1` | MIT | UI library |
| `drizzle-orm`, `drizzle-kit` | `0.45.4` / `0.31.11` | Apache-2.0 | ORM & migration generator |
| `better-sqlite3-multiple-ciphers` | `13.2.0` | MIT (SQLite3MultipleCiphers: MIT/BSL/Public Domain components) | Encrypted SQLite driver |
| `zod` | `4.6.7` | MIT | Schema validation |
| `@node-rs/argon2` | `2.2.2` | MIT / Apache-2.0 | Argon2id hashing |
| `otpauth` | `9.6.0` | MIT | RFC 6238 TOTP |
| `jose` | `6.2.19` | MIT | Cloudflare Access JWT verification |
| `pino` | `10.4.0` | MIT | Structured JSON logger |
| `sharp` | `0.35.6` | Apache-2.0 | Image validation, EXIF strip, WebP/AVIF re-encode, 40 MP limit |
| `pdfjs-dist` | `6.5.438` | Apache-2.0 | PDF CDR rasterization parser |
| `@napi-rs/canvas` | `1.2.1` | MIT | Server-side canvas rendering for PDF CDR |
| `jsqr` | `1.4.0` | Apache-2.0 | QR code decoder for offsite-payment guard |
| `lucide-react` | `1.87.0` | ISC | SVG icons |
| `clsx`, `tailwind-merge`, `class-variance-authority` | `2.1.1` / `3.7.3` / `0.7.1` | MIT / Apache-2.0 | CSS class utilities |
| `@tanstack/react-query` | `5.108.4` | MIT | Client cache & mutations |
| `motion` | `14.14.0` | MIT | Animations |
| `tailwindcss`, `@tailwindcss/postcss` | `4.3.5` | MIT | CSS utility compiler |
| `typescript`, `vitest`, `tsx`, `ts-morph`, `eslint`, `eslint-config-next` | pinned in `package.json` | Apache-2.0 / MIT | Dev/test/lint tooling |

---

## 2. Fonts, Brand Assets & Media

| Asset | Source / License | Notes |
|---|---|---|
| Lifepartner24 Logo Mark (`public/brand/logo-*.svg`, `src/app/icon.svg`) | Client-owned (`assets/source/Lifepartner.jpg`) | Traced from client banner; vector original requested under `OI-28` |
| `Cormorant Garamond`, `Plus Jakarta Sans` (Phase 3B/4 self-hosted WOFF2) | SIL Open Font License 1.1 (OFL-1.1) | Self-hosted locally (`next/font/local` or `public/fonts/`); zero external CDN requests |
| `Noto Sans Telugu`, `Noto Sans Devanagari` (when Indic locales enabled, `OI-14`) | SIL Open Font License 1.1 (OFL-1.1) | Self-hosted locally if enabled |

> **Offsite Payment Policy Check:** Zero payment gateway SDKs (`razorpay`, `stripe`, `cashfree`, `paytm`, etc.) are present in `package.json` or `package-lock.json`.
