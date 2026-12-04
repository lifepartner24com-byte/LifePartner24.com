"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, UserCheck } from "lucide-react";
import type { getStaffQueueOverview, StaffQueueTab } from "@/server/dal";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type QueueData = ReturnType<typeof getStaffQueueOverview>;

const TABS: Array<{ key: StaffQueueTab; label: string }> = [
  { key: "new", label: "New Cases" },
  { key: "callbacks", label: "Callbacks Due" },
  { key: "my_cases", label: "My Cases" },
  { key: "stage2_review", label: "Stage 2 Review" },
];

export function DeskQueueClient({
  csrfToken,
  initialData,
}: {
  csrfToken: string;
  initialData: QueueData;
}) {
  const router = useRouter();
  const { pushToast } = useAppShell();
  const [data, setData] = useState(initialData);
  const [loadingTab, setLoadingTab] = useState<StaffQueueTab | null>(null);
  const [busyCaseId, setBusyCaseId] = useState<string | null>(null);

  const switchTab = async (tab: StaffQueueTab) => {
    setLoadingTab(tab);
    try {
      const next = await apiRequest<QueueData>(`/api/desk/queue?tab=${tab}`);
      setData(next);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Permission denied or unable to load tab.", "error");
    } finally {
      setLoadingTab(null);
    }
  };

  const selfAssign = async (caseId: string) => {
    setBusyCaseId(caseId);
    try {
      await apiRequest("/api/desk/queue", {
        method: "POST",
        csrfToken,
        body: { caseId },
      });
      pushToast("Case assigned to you.", "success");
      const next = await apiRequest<QueueData>(`/api/desk/queue?tab=${data.tab}`);
      setData(next);
      router.refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not self-assign case.", "error");
    } finally {
      setBusyCaseId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
        <div>
          <h1 className="font-display text-3xl font-semibold">Case Queues</h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Pick up unassigned Stage 1 intakes, overdue callbacks, and Stage 2 reviews.
          </p>
        </div>
        {data.openAlertsCount > 0 ? (
          <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--status-warning)]/40 bg-[var(--accent-gold-soft)] px-3.5 py-2 text-xs font-semibold">
            <AlertTriangle className="h-4 w-4 text-[var(--status-warning)]" aria-hidden="true" />
            <span>{data.openAlertsCount} open staff alert(s)</span>
          </div>
        ) : null}
      </div>

      <div role="tablist" aria-label="Case queue tabs" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={data.tab === t.key}
            disabled={loadingTab === t.key}
            onClick={() => void switchTab(t.key)}
            className={`rounded-xl border px-4 py-2 text-xs font-semibold transition ${
              data.tab === t.key
                ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {loadingTab === t.key ? "Loading..." : t.label}
          </button>
        ))}
      </div>

      {data.items.length === 0 ? (
        <EmptyStateCard
          title="Queue is clear"
          description="No cases currently match this queue view."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--ink-secondary)]">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Ref Code
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Subject
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  State
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Calls / Last Outcome
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  SLA / Callback
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {data.items.map((row) => (
                <tr
                  key={row.caseId}
                  className={row.isOverdueCallback ? "bg-amber-500/5" : undefined}
                >
                  <td className="px-4 py-3 font-mono font-semibold">{row.refCode}</td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[var(--ink-primary)]">{row.subjectName}</p>
                    <p className="text-[var(--ink-muted)]">
                      {row.relationship} · {row.gender} · ···{row.phoneLast4}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={row.state} />
                  </td>
                  <td className="px-4 py-3">
                    <span>{row.callAttempts} attempt(s)</span>
                    {row.lastCallOutcome ? (
                      <p className="text-[var(--ink-muted)]">Last: {row.lastCallOutcome}</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    {row.nextCallbackAt ? (
                      <p
                        className={
                          row.isOverdueCallback ? "font-semibold text-[var(--status-danger)]" : ""
                        }
                      >
                        CB: {formatIstDateTime(row.nextCallbackAt)}
                        {row.isOverdueCallback ? " (Overdue)" : ""}
                      </p>
                    ) : (
                      <span>SLA: {formatIstDateTime(row.slaDueAt)}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {data.tab === "new" || (!row.assignedDeskId && !row.assignedMatchmakerId) ? (
                        <button
                          type="button"
                          disabled={busyCaseId === row.caseId}
                          onClick={() => void selfAssign(row.caseId)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-2.5 py-1 font-semibold hover:opacity-90 disabled:opacity-50"
                        >
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Self-Assign</span>
                        </button>
                      ) : null}
                      <Link
                        href={`/desk/cases/${encodeURIComponent(row.caseId)}`}
                        className="inline-flex items-center rounded-lg bg-[var(--ink-primary)] px-2.5 py-1 font-semibold text-[var(--bg-surface)]"
                      >
                        Open Case
                      </Link>
                      {["Active", "MatchSuggested", "MemberInterested"].includes(row.state) ? (
                        <Link
                          href={`/desk/matching/${encodeURIComponent(row.caseId)}`}
                          className="inline-flex items-center rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 font-semibold"
                        >
                          Match
                        </Link>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
