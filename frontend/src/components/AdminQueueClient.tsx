"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, UserCheck } from "lucide-react";
import type { StaffQueueOverview, StaffQueueTab } from "@/lib/contracts";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type QueueData = StaffQueueOverview;

const TABS: Array<{ key: StaffQueueTab; label: string }> = [
  { key: "new", label: "New Cases" },
  { key: "callbacks", label: "Callbacks Due" },
  { key: "my_cases", label: "Active & Open" },
  { key: "stage2_review", label: "Stage 2 Review" },
];

export function AdminQueueClient({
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
      const next = await apiRequest<QueueData>(`/api/admin/queue?tab=${tab}`);
      setData(next);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : "Unable to load case queue tab.",
        "error",
      );
    } finally {
      setLoadingTab(null);
    }
  };

  const selfAssign = async (caseId: string) => {
    setBusyCaseId(caseId);
    try {
      await apiRequest("/api/admin/queue", {
        method: "POST",
        csrfToken,
        body: { caseId },
      });
      pushToast("Case picked up for handling.", "success");
      const next = await apiRequest<QueueData>(`/api/admin/queue?tab=${data.tab}`);
      setData(next);
      router.refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not assign case.", "error");
    } finally {
      setBusyCaseId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="lp-eyebrow">Verification &amp; Lifecycle</p>
          <h1 className="mt-1 !text-3xl">Case Queues</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Pick up new Stage 1 intakes, overdue verification callbacks, and Stage 2 reviews.
          </p>
        </div>
        {data.openAlertsCount > 0 ? (
          <div className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent-gold-light)] bg-[var(--accent-gold-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-gold-text)]">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{data.openAlertsCount} open alert(s)</span>
          </div>
        ) : null}
      </header>

      <div
        role="tablist"
        aria-label="Case queue tabs"
        className="inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={data.tab === t.key}
            disabled={loadingTab === t.key}
            onClick={() => void switchTab(t.key)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              data.tab === t.key
                ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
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
        <div className="lp-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)]">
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
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.items.map((row) => (
                  <tr
                    key={row.caseId}
                    className={`align-middle transition-colors hover:bg-[var(--bg-surface-subtle)]/35 ${
                      row.isOverdueCallback ? "bg-[#fbf3e0]/50" : ""
                    }`}
                  >
                    <td className="px-4 py-3 font-mono font-semibold whitespace-nowrap text-[var(--ink-primary)]">
                      {row.refCode}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[var(--ink-primary)]">{row.subjectName}</p>
                      <p className="text-[var(--ink-muted)]">
                        {row.relationship} · {row.gender} · ···{row.phoneLast4}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge label={row.state} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="text-[var(--ink-primary)]">{row.callAttempts} attempt(s)</span>
                      {row.lastCallOutcome ? (
                        <p className="text-[var(--ink-muted)]">Last: {row.lastCallOutcome}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums">
                      {row.nextCallbackAt ? (
                        <p
                          className={
                            row.isOverdueCallback
                              ? "font-semibold text-[var(--status-danger)]"
                              : "text-[var(--ink-primary)]"
                          }
                        >
                          CB: {formatIstDateTime(row.nextCallbackAt)}
                          {row.isOverdueCallback ? " (Overdue)" : ""}
                        </p>
                      ) : (
                        <span className="text-[var(--ink-muted)]">
                          SLA: {formatIstDateTime(row.slaDueAt)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        {data.tab === "new" ||
                        (!row.assignedDeskId && !row.assignedMatchmakerId) ? (
                          <button
                            type="button"
                            disabled={busyCaseId === row.caseId}
                            onClick={() => void selfAssign(row.caseId)}
                            className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[30px] !px-2.5 !text-[11px]"
                          >
                            <UserCheck
                              className="h-3.5 w-3.5 text-[var(--accent-gold-text)]"
                              aria-hidden="true"
                            />
                            <span>Assign</span>
                          </button>
                        ) : null}
                        <Link
                          href={`/admin/cases/${encodeURIComponent(row.caseId)}`}
                          className="lp-btn lp-btn-primary lp-btn-sm !min-h-[30px] !px-3 !text-[11px]"
                        >
                          Open Case
                        </Link>
                        {["Active", "MatchSuggested", "MemberInterested"].includes(row.state) ? (
                          <Link
                            href={`/admin/matching/${encodeURIComponent(row.caseId)}`}
                            className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[30px] !px-2.5 !text-[11px]"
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
        </div>
      )}
    </div>
  );
}
