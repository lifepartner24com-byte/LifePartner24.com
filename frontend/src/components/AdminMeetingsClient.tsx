"use client";

import { useState } from "react";
import type { StaffMeetingItem } from "@/lib/contracts";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type MeetingItem = StaffMeetingItem;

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
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <p className="lp-eyebrow">Family Meetings</p>
        <h1 className="mt-1 !text-3xl">Meetings &amp; Outcomes</h1>
      </header>

      {items.length === 0 ? (
        <EmptyStateCard
          title="No scheduled meetings"
          description="Meetings arranged from consented introductions appear here."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((m) => (
            <section key={m.id} className="lp-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold capitalize text-[var(--ink-primary)]">
                    {m.mode.replaceAll("_", " ")} · {formatIstDateTime(m.scheduledAt)}
                  </p>
                  {m.locationNote ? (
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">{m.locationNote}</p>
                  ) : null}
                </div>
                <StatusBadge label={m.status} />
              </div>

              {m.status === "scheduled" ? (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void recordOutcome(m.id, "proceeding", "proceeding")}
                    className="lp-btn lp-btn-sm rounded-lg bg-[#2e7d4f] text-white hover:bg-[#256640] disabled:opacity-50"
                  >
                    Both Proceeding (Close Matched)
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void recordOutcome(m.id, "not_proceeding", "undecided")}
                    className="lp-btn lp-btn-quiet lp-btn-sm"
                  >
                    Not Proceeding
                  </button>
                </div>
              ) : (
                <p className="mt-3 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--ink-muted)]">
                  Outcome: A={m.aOutcome ?? "—"} · B={m.bOutcome ?? "—"}
                </p>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
