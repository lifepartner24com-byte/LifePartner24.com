"use client";

import { useState } from "react";
import Link from "next/link";
import type { StaffQueueOverview, StaffQueueTab } from "@/lib/contracts";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type QueueData = StaffQueueOverview;

const TABS: Array<{ key: StaffQueueTab; label: string }> = [
  { key: "registered", label: "Registered Users" },
  { key: "new", label: "Stage 1 Done" },
  { key: "callbacks", label: "Callbacks Due" },
  { key: "stage2_review", label: "Stage 2 Review" },
  { key: "active", label: "Active Users" },
];

export function AdminQueueClient({
  initialData,
}: {
  csrfToken: string;
  initialData: QueueData;
}) {
  const { pushToast } = useAppShell();
  const [data, setData] = useState(initialData);
  const [loadingTab, setLoadingTab] = useState<StaffQueueTab | null>(null);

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

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="border-b border-[var(--border-subtle)] pb-4 sm:pb-5">
        <p className="lp-eyebrow">Verification &amp; Lifecycle</p>
        <h1 className="mt-0.5 !text-2xl sm:mt-1 sm:!text-3xl">Member Pipeline</h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)] sm:text-sm">
          Track every member from registration through Stage 1 verification, callbacks, Stage 2
          review, and active matchmaking.
        </p>
      </header>

      <div
        role="tablist"
        aria-label="Member pipeline tabs"
        className="grid w-full grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:inline-flex sm:w-auto sm:flex-wrap"
      >
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={data.tab === t.key}
            disabled={loadingTab === t.key}
            onClick={() => void switchTab(t.key)}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs font-medium transition sm:px-3.5 ${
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
        <>
          {/* Mobile cards */}
          <div className="space-y-2.5 md:hidden">
            {data.items.map((row) => (
              <article
                key={`m:${row.caseId || row.refCode}`}
                className={`lp-card space-y-2.5 p-4 text-xs ${
                  row.isOverdueCallback ? "border-[#d4a548] bg-[#fbf3e0]/40" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--ink-primary)]">
                      {row.subjectName}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] font-semibold text-[var(--accent-gold-text)]">
                      {row.refCode}
                    </p>
                  </div>
                  <StatusBadge label={row.state} />
                </div>

                <div className="space-y-0.5 text-[11px] text-[var(--ink-secondary)]">
                  <p className="capitalize">
                    {row.relationship} · {row.gender} ·{" "}
                    <span className="font-medium text-[var(--ink-primary)] tabular-nums">
                      {row.phoneE164 ?? `···${row.phoneLast4}`}
                    </span>
                  </p>
                  <p className="text-[var(--ink-muted)]">
                    {row.callAttempts} call attempt(s)
                    {row.lastCallOutcome ? ` · Last: ${row.lastCallOutcome}` : ""}
                  </p>
                  {row.nextCallbackAt ? (
                    <p
                      className={
                        row.isOverdueCallback
                          ? "font-semibold text-[var(--status-danger)]"
                          : "text-[var(--ink-muted)]"
                      }
                    >
                      Callback: {formatIstDateTime(row.nextCallbackAt)}
                      {row.isOverdueCallback ? " (Overdue)" : ""}
                    </p>
                  ) : (
                    <p className="text-[var(--ink-muted)]">
                      SLA: {formatIstDateTime(row.slaDueAt)}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                  {row.caseId ? (
                    ["Active", "MatchSuggested", "MemberInterested", "CounterpartyFlagged", "BothConsented", "MeetingScheduled"].includes(row.state) ? (
                      <Link
                        href={`/admin/matching/${encodeURIComponent(row.caseId)}`}
                        className="lp-btn lp-btn-primary lp-btn-sm !min-h-[32px] !px-3.5 !text-xs"
                      >
                        Match
                      </Link>
                    ) : (
                      <Link
                        href={`/admin/cases/${encodeURIComponent(row.caseId)}`}
                        className="lp-btn lp-btn-primary lp-btn-sm !min-h-[32px] !px-3.5 !text-xs"
                      >
                        Open Case
                      </Link>
                    )
                  ) : (
                    <Link
                      href={`/admin/users?search=${encodeURIComponent(row.subjectName)}`}
                      className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[32px] !px-3 !text-xs"
                    >
                      View User
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>

          {/* Desktop table */}
          <div className="lp-card hidden overflow-hidden md:block">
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
                    key={row.caseId || row.refCode}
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
                        {row.relationship} · {row.gender} · {row.phoneE164 ?? `···${row.phoneLast4}`}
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
                        {row.caseId ? (
                          ["Active", "MatchSuggested", "MemberInterested", "CounterpartyFlagged", "BothConsented", "MeetingScheduled"].includes(row.state) ? (
                            <Link
                              href={`/admin/matching/${encodeURIComponent(row.caseId)}`}
                              className="lp-btn lp-btn-primary lp-btn-sm !min-h-[30px] !px-3 !text-[11px]"
                            >
                              Match
                            </Link>
                          ) : (
                            <Link
                              href={`/admin/cases/${encodeURIComponent(row.caseId)}`}
                              className="lp-btn lp-btn-primary lp-btn-sm !min-h-[30px] !px-3 !text-[11px]"
                            >
                              Open Case
                            </Link>
                          )
                        ) : (
                          <Link
                            href={`/admin/users?search=${encodeURIComponent(row.subjectName)}`}
                            className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[30px] !px-3 !text-[11px]"
                          >
                            View User
                          </Link>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        </>
      )}
    </div>
  );
}
