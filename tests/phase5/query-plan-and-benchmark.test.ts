import { afterEach, describe, expect, it } from "vitest";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(() => {
  harness?.cleanup();
  harness = null;
});

function explainQuery(
  sqlite: TestDbHarness["conn"]["sqlite"],
  sql: string,
  params: unknown[] = [],
): string[] {
  const rows = sqlite.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...params) as Array<{
    detail: string;
  }>;
  return rows.map((r) => r.detail);
}

describe("Phase 5 Hot-Path EXPLAIN QUERY PLAN Verification", () => {
  it("uses dedicated indexes (zero full SCAN <table>) across all DATABASE_SCHEMA §5 hot paths", () => {
    const h = createTestDbHarness();
    harness = h;
    const { sqlite } = h.conn;

    const queries: Array<{ label: string; sql: string; params: unknown[] }> = [
      {
        label: "accounts phone_hash",
        sql: "SELECT id FROM accounts WHERE phone_hash = ? LIMIT 1",
        params: [Buffer.alloc(32)],
      },
      {
        label: "cases new queue",
        sql: `SELECT c.id FROM cases c
              WHERE c.state IN ('Submitted','DeskCallPending') AND c.assigned_desk_id IS NULL
              ORDER BY c.created_at, c.id LIMIT 30`,
        params: [],
      },
      {
        label: "cases callbacks",
        sql: `SELECT c.id FROM cases c
              WHERE c.state IN ('DeskCallPending','Called') AND c.next_callback_at IS NOT NULL
              ORDER BY c.next_callback_at, c.id LIMIT 30`,
        params: [],
      },
      {
        label: "profiles matchable filter",
        sql: `SELECT id FROM profiles
              WHERE is_matchable = 1 AND gender = 'female' AND religion_id = 'rel_hindu'
                AND marital_status = 'never_married' AND birth_ym BETWEEN 199001 AND 200012`,
        params: [],
      },
      {
        label: "consent lookup",
        sql: `SELECT status FROM consent_records
              WHERE profile_id = ? AND consent_type = 'listing' AND scope_ref = ''
              ORDER BY created_at DESC LIMIT 1`,
        params: ["p1"],
      },
      {
        label: "suggestions by case",
        sql: "SELECT id FROM suggestions WHERE case_id = ? AND status = 'sent' ORDER BY created_at",
        params: ["c1"],
      },
      {
        label: "open introductions queue",
        sql: `SELECT id FROM introductions
              WHERE state IN ('flagged','b_contacted','consented','shared','meeting')
              ORDER BY updated_at`,
        params: [],
      },
      {
        label: "in-app notifications inbox",
        sql: `SELECT id FROM notifications
              WHERE account_id = ? AND channel = 'in_app'
              ORDER BY created_at DESC`,
        params: ["a1"],
      },
      {
        label: "ledger status queue",
        sql: "SELECT id FROM payment_ledger_entries WHERE status = 'recorded' ORDER BY received_on",
        params: [],
      },
      {
        label: "abandoned drafts cleanup",
        sql: "SELECT id FROM intake_drafts WHERE updated_at <= ?",
        params: [1000],
      },
    ];

    for (const q of queries) {
      const plans = explainQuery(sqlite, q.sql, q.params);
      expect(plans.length, `Expected query plan for ${q.label}`).toBeGreaterThan(0);
      for (const detail of plans) {
        const unindexedScan =
          /\bSCAN\b/i.test(detail) && !/\bUSING (?:COVERING )?INDEX\b/i.test(detail);
        expect(unindexedScan, `Full table SCAN detected on "${q.label}": ${detail}`).toBe(false);
      }
    }
  });
});
