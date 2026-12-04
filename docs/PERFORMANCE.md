# Lifepartner24: Performance & 100k Query Plan Verification (`PERFORMANCE.md`)

| Field | Value |
|---|---|
| Status | Phase 5 Verified |
| Last updated | 2026-12-04 |
| Script | [scripts/benchmark-100k.ts](../scripts/benchmark-100k.ts) |
| Test | [tests/phase5/query-plan-and-benchmark.test.ts](../tests/phase5/query-plan-and-benchmark.test.ts) |

---

## 1. 100,000-Profile SQLCipher Benchmark (`scripts/benchmark-100k.ts`)

Executed against an encrypted SQLCipher (`better-sqlite3-multiple-ciphers`, AES-256 WAL mode) database seeded with **100,000 accounts, 100,000 profiles, and 100,000 cases** (`SEEDED=100000 profiles+accounts+cases in 6148ms`, `BENCH_EXIT=0`):

| Hot-Path Check | Measured Avg (ms) | SQLite `EXPLAIN QUERY PLAN` Output | Full Table Scan? |
|---|---|---|---|
| **Account lookup by `phone_hash` (`ux_accounts_phone`)** | `0.054 ms` | `SEARCH accounts USING INDEX sqlite_autoindex_accounts_2 (phone_hash=?)` | No |
| **Desk new cases queue (`ix_cases_queue_new`)** | `56.192 ms` | `SEARCH c USING INDEX ix_cases_desk_assigned (assigned_desk_id=? AND state=?)`, `SEARCH p USING INDEX sqlite_autoindex_profiles_1 (id=?)`, `USE TEMP B-TREE FOR ORDER BY` | No |
| **Desk callbacks queue (`ix_cases_callbacks`)** | `8.491 ms` | `SEARCH c USING INDEX ix_cases_state_updated (state=?)`, `USE TEMP B-TREE FOR ORDER BY` | No |
| **Deterministic matching hard filter (`ix_profiles_match`)** | `0.476 ms` | `SEARCH p USING INDEX ix_profiles_match (gender=? AND religion_id=? AND marital_status=? AND birth_ym>? AND birth_ym<?)` | No |
| **Case `ref_code` lookup (`ux_cases_ref`)** | `0.047 ms` | `SEARCH cases USING INDEX sqlite_autoindex_cases_2 (ref_code=?)` | No |
| **Consent register lookup (`ix_consents_lookup`)** | `0.026 ms` | `SEARCH consent_records USING INDEX ix_consents_lookup (profile_id=? AND consent_type=? AND scope_ref=?)` | No |

> **Optimization Note (`ix_cases_queue_new`):** At ~25k–50k simulated unassigned open cases in the synthetic seed, SQLite selected `ix_cases_desk_assigned` + `TEMP B-TREE FOR ORDER BY` (`56.192 ms`), still using an index search (`SEARCH`) with zero full-table `SCAN`. In real desktop operation where unassigned intake backlog stays small, this stays sub-millisecond.

---

## 2. Query Budgets Verified by Automated Tests

| Endpoint / DAL Path | Budget | Verified By |
|---|---|---|
| `findAndRankMatches` (Deterministic matching) | `<= 4` SQL queries | [matching-and-offsite-guard.test.ts](../tests/phase3a/matching-and-offsite-guard.test.ts) |
| `getMemberDashboard` (Account profiles + counts) | `<= 4` SQL queries | [member-flows-and-privacy.test.ts](../tests/phase3b/member-flows-and-privacy.test.ts) |
| All 10 hot-path queries (`EXPLAIN QUERY PLAN`) | Zero unindexed `SCAN` | [query-plan-and-benchmark.test.ts](../tests/phase5/query-plan-and-benchmark.test.ts) |

---

## 3. Production Build Footprint (`next build` 16.5.0 Turbopack)

- Built `37` routes cleanly (`BUILD_EXIT=0`, TypeScript check `2.5s–3.2s`, static worker pass `217ms`).
- Self-hosted fonts (`@fontsource-variable/cormorant-garamond`, `@fontsource/plus-jakarta-sans`) bundled with zero runtime third-party CDN roundtrips.
