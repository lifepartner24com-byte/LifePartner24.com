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
      <div className="lp-card flex flex-wrap items-center justify-between gap-3 p-6 sm:p-8">
        <div>
          <p className="lp-eyebrow">Verification &amp; Lifecycle</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[#303039]">
            Case Queues
          </h1>
          <p className="mt-1 text-sm text-[#69686A]">
            Pick up new Stage 1 intakes, overdue verification callbacks, and Stage 2 reviews.
          </p>
        </div>
        {data.openAlertsCount > 0 ? (
          <div className="inline-flex items-center gap-2 rounded-full border border-[#DED1A3] bg-[#F1EFE4] px-4 py-2 text-xs font-semibold text-[#8E7735]">
            <AlertTriangle className="h-4 w-4 text-[#C6B16D]" aria-hidden="true" />
            <span>{data.openAlertsCount} open alert(s)</span>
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
            className={`rounded-full border px-4 py-2 text-xs font-medium transition ${
              data.tab === t.key
                ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                : "border-[#E6E1D3] bg-[#FAF9F1] text-[#69686A] hover:text-[#303039]"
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
              <thead className="border-b border-[#E6E1D3] bg-[#F1EFE4] text-[#303039]">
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
              <tbody className="divide-y divide-[#E6E1D3]">
                {data.items.map((row) => (
                  <tr
                    key={row.caseId}
                    className={row.isOverdueCallback ? "bg-[#FBF3E0]/50" : undefined}
                  >
                    <td className="px-4 py-3.5 font-mono font-semibold text-[#303039]">
                      {row.refCode}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#303039]">{row.subjectName}</p>
                      <p className="text-[#69686A]">
                        {row.relationship} · {row.gender} · ···{row.phoneLast4}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge label={row.state} />
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="text-[#303039]">{row.callAttempts} attempt(s)</span>
                      {row.lastCallOutcome ? (
                        <p className="text-[#69686A]">Last: {row.lastCallOutcome}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3.5">
                      {row.nextCallbackAt ? (
                        <p
                          className={
                            row.isOverdueCallback
                              ? "font-semibold text-[#B43C3C]"
                              : "text-[#303039]"
                          }
                        >
                          CB: {formatIstDateTime(row.nextCallbackAt)}
                          {row.isOverdueCallback ? " (Overdue)" : ""}
                        </p>
                      ) : (
                        <span className="text-[#69686A]">
                          SLA: {formatIstDateTime(row.slaDueAt)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex flex-wrap gap-2">
                        {data.tab === "new" ||
                        (!row.assignedDeskId && !row.assignedMatchmakerId) ? (
                          <button
                            type="button"
                            disabled={busyCaseId === row.caseId}
                            onClick={() => void selfAssign(row.caseId)}
                            className="inline-flex items-center gap-1 rounded-full border border-[#DED1A3] bg-[#F1EFE4] px-3 py-1 font-medium text-[#303039] hover:border-[#C6B16D] disabled:opacity-50"
                          >
                            <UserCheck className="h-3.5 w-3.5 text-[#8E7735]" aria-hidden="true" />
                            <span>Assign</span>
                          </button>
                        ) : null}
                        <Link
                          href={`/admin/cases/${encodeURIComponent(row.caseId)}`}
                          className="lp-btn-primary px-3 py-1 text-xs"
                        >
                          Open Case
                        </Link>
                        {["Active", "MatchSuggested", "MemberInterested"].includes(row.state) ? (
                          <Link
                            href={`/admin/matching/${encodeURIComponent(row.caseId)}`}
                            className="lp-btn-quiet px-3 py-1 text-xs"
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
