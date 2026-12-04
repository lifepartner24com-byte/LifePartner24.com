# Lifepartner24: Technology Stack (`TECH_STACK.md`)

| Field | Value |
|---|---|
| Status | Phase 2 pinned stack |
| Last updated | 2026-12-04 |
| Related | [ARCHITECTURE.md](ARCHITECTURE.md), [DECISIONS.md](DECISIONS.md), [LICENSES.md](LICENSES.md) |

Every dependency is exact-pinned in `package.json` (`--save-exact`) with `package-lock.json` committed.

| Technology | Pinned Version | Role & Request Flow | Main Alternative Considered |
|---|---|---|---|
| **Next.js (App Router)** | `16.5.0` | Full-stack React SSR server bound to `127.0.0.1:3000`. `src/proxy.ts` enforces `www`/`desk` host routing and nonce CSP; Server Components & Route Handlers handle member/staff flows. | Remix / React Router v7 or Express + separate SPA (more glue for SSR + nonce CSP). |
| **React / React DOM** | `19.3.1` | UI rendering (Server Components by default, Client Components only for interactive forms/controls). | Preact / Vue / SvelteKit. |
| **TypeScript** | `6.0.3` | Strict compile-time type safety (`strict: true`), especially enforcing the `Principal` first-arg contract in `src/server/dal/**`. | Plain JavaScript + JSDoc (weaker boundary checks). |
| **Tailwind CSS** | `4.3.5` | Utility styling mapped to `DESIGN.md` CSS custom properties (navy, warm gold, ivory; light/dark modes). | Vanilla CSS Modules or Styled Components (runtime CSS conflicts with strict CSP). |
| **shadcn/ui primitives + CVA + clsx + tailwind-merge** | `0.7.1` / `2.1.1` / `3.7.3` | Accessible headless/styled UI primitives copied into `src/components/ui/` with zero third-party runtime styling lock-in. | MUI or Ant Design (heavy bundle, template look). |
| **Motion (`motion`)** | `14.14.0` | Transform/opacity animations honoring `prefers-reduced-motion` (staggered headings, scroll reveals). | GSAP (heavier licensing/bundle) or CSS-only transitions. |
| **TanStack Query** | `5.108.4` | Browser-only private cache & optimistic mutations with rollback/toast for low-risk member/staff actions. | SWR (less structured mutation rollback) or Redux Toolkit (unnecessary boilerplate). |
| **Zod** | `4.6.7` | Schema validation on startup env config, every API/action boundary, ledger free-text normalizer, and settings JSON. | Valibot or Yup. |
| **`better-sqlite3-multiple-ciphers`** | `13.2.0` | Embedded SQLite `3.54.1` with SQLCipher AES-256 encryption, WAL mode, FTS5 (`contentless_delete=1`), and synchronous ACIDS. | Local PostgreSQL (higher Windows ops burden) or plain `better-sqlite3` (no encryption at rest). |
| **Drizzle ORM + Drizzle Kit** | `0.45.4` / `0.31.11` | Parameterized SQL query builder (SQLi prevention) and versioned SQL migrations applied by the app's keyed connection. | Prisma (heavy Rust binary engine, poorer SQLCipher pragma control) or raw SQL strings. |
| **`@node-rs/argon2`** | `2.2.2` | Native Argon2id (`m=64 MiB, t=3, p=1`) hashing for staff passwords and staff recovery codes. | `bcrypt` (weaker memory-hardness) or Node `scrypt`. |
| **`otpauth`** | `9.6.0` | RFC 6238 TOTP generation and ±1-step verification with replay step tracking for mandatory staff MFA. | `speakeasy` (unmaintained). |
| **`jose`** | `6.2.19` | Verifies Cloudflare Access `Cf-Access-Jwt-Assertion` JWTs against Cloudflare's JWKS and audience tag. | `jsonwebtoken` (lacks native WebCrypto/JWK remote set caching). |
| **`pino`** | `10.4.0` | Fast structured JSON logging with built-in path redaction for PII, OTPs, phones, tokens, and cookies. | `winston` (slower, weaker redaction ergonomics). |
| **`lucide-react`** | `1.87.0` | Single consistent SVG icon set across the entire app. | Heroicons or Phosphor Icons. |
| **Vitest + `ts-morph`** | `5.1.2` / `28.0.0` | Unit/integration test runner and TypeScript AST import-graph enforcement for the DAL boundary. | Jest (slower ESM/TS setup). |
| **ESLint + `eslint-config-next`** | `9.39.5` / `16.5.0` | Static checks including `no-restricted-imports` blocking direct DB access outside `src/server/dal/**`. | Biome (currently lacks Next.js core-web-vitals plugin parity). |
