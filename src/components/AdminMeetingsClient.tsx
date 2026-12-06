"use client";

import { useState } from "react";
import type { listStaffMeetingsQueue } from "@/server/dal";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type MeetingItem = ReturnType<typeof listStaffMeetingsQueue>[number];

export function AdminMeetingsClient({
  csrfToken,
  initialItems,
}: {
  csrfToken: string;
  initialItems: MeetingItem[];
}) {
  const { pushToast } = useAppShell();
  const [items, setItems] = useState(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);

  const recordOutcome = async (
    meetingId: string,
    aOutcome: "proceeding" | "not_proceeding" | "undecided",
    bOutcome: "proceeding" | "not_proceeding" | "undecided",
  ) => {
    setBusyId(meetingId);
    try {
      const res = await apiRequest<{ closedMatched: boolean }>("/api/admin/meetings", {
        method: "POST",
        csrfToken,
        body: { meetingId, aOutcome, bOutcome },
      });
      const fresh = await apiRequest<{ meetings: MeetingItem[] }>("/api/admin/meetings");
      setItems(fresh.meetings);
      pushToast(
        res.closedMatched
          ? "Both sides proceeding — cases closed as Matched."
          : "Meeting outcome recorded.",
        "success",
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not record outcome.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="lp-card p-6 sm:p-8">
        <p className="lp-eyebrow">Family Meetings</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-[#303039]">
          Meetings &amp; Outcomes
        </h1>
      </header>

      {items.length === 0 ? (
        <EmptyStateCard
          title="No scheduled meetings"
          description="Meetings arranged from consented introductions appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((m) => (
            <section key={m.id} className="lp-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#303039]">
                    {m.mode} · {formatIstDateTime(m.scheduledAt)}
                  </p>
                  {m.locationNote ? (
                    <p className="mt-0.5 text-xs text-[#69686A]">{m.locationNote}</p>
                  ) : null}
                </div>
                <StatusBadge label={m.status} />
              </div>

              {m.status === "scheduled" ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void recordOutcome(m.id, "proceeding", "proceeding")}
                    className="rounded-full bg-[#2E7D4F] px-4 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                  >
                    Both Proceeding (Close Matched)
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void recordOutcome(m.id, "not_proceeding", "undecided")}
                    className="lp-btn-quiet px-4 py-1.5 text-xs"
                  >
                    Not Proceeding (Return to Suggestions)
                  </button>
                </div>
              ) : (
                <p className="mt-2 text-xs text-[#69686A]">
                  Outcome: A={m.aOutcome ?? "—"}, B={m.bOutcome ?? "—"}
                </p>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
