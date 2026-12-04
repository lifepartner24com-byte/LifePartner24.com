"use client";

import { useState } from "react";
import type { listStaffMeetingsQueue } from "@/server/dal";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type MeetingItem = ReturnType<typeof listStaffMeetingsQueue>[number];

export function DeskMeetingsClient({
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
      const res = await apiRequest<{ closedMatched: boolean }>("/api/desk/meetings", {
        method: "POST",
        csrfToken,
        body: { meetingId, aOutcome, bOutcome },
      });
      const fresh = await apiRequest<{ meetings: MeetingItem[] }>("/api/desk/meetings");
      setItems(fresh.meetings);
      pushToast(
        res.closedMatched
          ? "Both sides proceeding — cases closed as Matched!"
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
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h1 className="font-display text-3xl font-semibold">Meetings & Outcomes</h1>
      </header>

      {items.length === 0 ? (
        <EmptyStateCard
          title="No scheduled meetings"
          description="Meetings arranged from consented introductions appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((m) => (
            <section
              key={m.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm">
                    {m.mode} · {formatIstDateTime(m.scheduledAt)}
                  </p>
                  {m.locationNote ? (
                    <p className="text-xs text-[var(--ink-secondary)]">{m.locationNote}</p>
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
                    className="rounded-xl bg-[var(--status-success)] px-3.5 py-1.5 text-xs font-semibold text-white"
                  >
                    Both Proceeding (Close Matched)
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void recordOutcome(m.id, "not_proceeding", "undecided")}
                    className="rounded-xl border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs font-semibold"
                  >
                    Not Proceeding (Return to Suggestions)
                  </button>
                </div>
              ) : (
                <p className="mt-2 text-xs text-[var(--ink-muted)]">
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
