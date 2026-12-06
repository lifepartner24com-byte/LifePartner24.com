import { afterEach, describe, expect, it } from "vitest";
import { createTestDbHarness, type TestDbHarness } from "../helpers/test-env";

let harness: TestDbHarness | null = null;

afterEach(async () => {
  await harness?.cleanup();
  harness = null;
});

function extractStages(plan: Record<string, unknown>, out: string[] = []): string[] {
  const stage = typeof plan.stage === "string" ? plan.stage : null;
  if (stage) out.push(stage);
  if (plan.inputStage && typeof plan.inputStage === "object") {
    extractStages(plan.inputStage as Record<string, unknown>, out);
  }
  if (Array.isArray(plan.inputStages)) {
    for (const child of plan.inputStages) {
      if (child && typeof child === "object") {
        extractStages(child as Record<string, unknown>, out);
      }
    }
  }
  return out;
}

describe("Phase 5 MongoDB Hot-Path Explain Plan Verification", () => {
  it("uses dedicated indexes (zero COLLSCAN) across all hot-path queries", async () => {
    const h = await createTestDbHarness();
    harness = h;
    const { db } = h.conn;

    const checks: Array<{
      label: string;
      run: () => Promise<Record<string, unknown>>;
    }> = [
      {
        label: "accounts phoneHash",
        run: () =>
          db
            .collection("accounts")
            .find({ phoneHash: Buffer.alloc(32), deletedAt: null })
            .limit(1)
            .explain("queryPlanner"),
      },
      {
        label: "cases new queue",
        run: () =>
          db
            .collection("cases")
            .find({ state: { $in: ["Submitted", "DeskCallPending"] }, assignedDeskId: null })
            .sort({ createdAt: 1, id: 1 })
            .limit(30)
            .explain("queryPlanner"),
      },
      {
        label: "cases callbacks",
        run: () =>
          db
            .collection("cases")
            .find({
              state: { $in: ["DeskCallPending", "Called"] },
              nextCallbackAt: { $ne: null },
            })
            .sort({ nextCallbackAt: 1, id: 1 })
            .limit(30)
            .explain("queryPlanner"),
      },
      {
        label: "profiles matchable filter",
        run: () =>
          db
            .collection("profiles")
            .find({
              isMatchable: 1,
              pausedAt: null,
              deletedAt: null,
              gender: "female",
              religionId: "rel_hindu",
              maritalStatus: "never_married",
              birthYm: { $gte: 199001, $lte: 200012 },
            })
            .explain("queryPlanner"),
      },
      {
        label: "consent lookup",
        run: () =>
          db
            .collection("consent_records")
            .find({ profileId: "p1", consentType: "listing", scopeRef: "" })
            .sort({ createdAt: -1 })
            .limit(1)
            .explain("queryPlanner"),
      },
      {
        label: "suggestions by case",
        run: () =>
          db
            .collection("suggestions")
            .find({ caseId: "c1", status: "sent" })
            .sort({ createdAt: 1 })
            .explain("queryPlanner"),
      },
      {
        label: "open introductions queue",
        run: () =>
          db
            .collection("introductions")
            .find({ state: { $in: ["flagged", "b_contacted", "consented", "shared", "meeting"] } })
            .sort({ updatedAt: 1 })
            .explain("queryPlanner"),
      },
      {
        label: "in-app notifications inbox",
        run: () =>
          db
            .collection("notifications")
            .find({ accountId: "a1", channel: "in_app" })
            .sort({ createdAt: -1 })
            .explain("queryPlanner"),
      },
      {
        label: "ledger status queue",
        run: () =>
          db
            .collection("payment_ledger_entries")
            .find({ status: "recorded" })
            .sort({ receivedOn: 1 })
            .explain("queryPlanner"),
      },
      {
        label: "abandoned drafts cleanup",
        run: () =>
          db
            .collection("intake_drafts")
            .find({ updatedAt: { $lte: 1000 } })
            .explain("queryPlanner"),
      },
    ];

    for (const q of checks) {
      const exp = await q.run();
      const winningPlan = (exp.queryPlanner as Record<string, unknown> | undefined)
        ?.winningPlan as Record<string, unknown> | undefined;
      expect(winningPlan, `Expected queryPlanner for ${q.label}`).toBeTruthy();
      const stages = extractStages(winningPlan!);
      expect(stages.includes("COLLSCAN"), `COLLSCAN detected on "${q.label}": ${stages.join(" -> ")}`).toBe(
        false,
      );
      expect(
        stages.includes("IXSCAN") || stages.includes("EXPRESS_IXSCAN"),
        `Expected IXSCAN on "${q.label}": ${stages.join(" -> ")}`,
      ).toBe(true);
    }
  });
});
