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
          ? "Match Confirmed — both profiles removed from Find Matches and set private."
          : "Match Rejected — both profiles remain eligible in Find Matches.",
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
                  {m.memberAName || m.memberBName ? (
                    <p className="font-display text-base font-semibold text-[var(--ink-primary)]">
                      {m.memberAName ?? "Member A"}{" "}
                      <span className="font-mono text-[11px] font-normal text-[var(--accent-gold-text)]">
                        ({m.memberARef ?? "—"})
                      </span>{" "}
                      &amp; {m.memberBName ?? "Member B"}{" "}
                      <span className="font-mono text-[11px] font-normal text-[var(--accent-gold-text)]">
                        ({m.memberBRef ?? "—"})
                      </span>
                    </p>
                  ) : null}
                  <p className="mt-1 text-sm font-semibold capitalize text-[var(--ink-primary)]">
                    {m.mode.replaceAll("_", " ")} · {formatIstDateTime(m.scheduledAt)}
                  </p>
                  {m.locationNote ? (
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">{m.locationNote}</p>
                  ) : null}
                </div>
                <StatusBadge
                  label={
                    m.status === "held" &&
                    m.aOutcome === "proceeding" &&
                    m.bOutcome === "proceeding"
                      ? "Match Confirmed"
                      : m.status === "held" &&
                          (m.aOutcome === "not_proceeding" || m.bOutcome === "not_proceeding")
                        ? "Match Rejected"
                        : m.status
                  }
                />
              </div>

              {m.status === "scheduled" ? (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void recordOutcome(m.id, "proceeding", "proceeding")}
                    className="lp-btn lp-btn-sm rounded-lg bg-[#2e7d4f] text-white hover:bg-[#256640] disabled:opacity-50"
                  >
                    Match Confirmed
                  </button>
                  <button
                    type="button"
                    disabled={busyId === m.id}
                    onClick={() => void recordOutcome(m.id, "not_proceeding", "not_proceeding")}
                    className="lp-btn lp-btn-sm rounded-lg border border-[#e5b8b8] bg-[#fdf2f2] text-[#b43c3c] hover:bg-[#fae2e2] disabled:opacity-50"
                  >
                    Match Rejected
                  </button>
                </div>
              ) : (
                <p className="mt-3 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--ink-muted)]">
                  {m.aOutcome === "proceeding" && m.bOutcome === "proceeding"
                    ? "Match Confirmed — both profiles removed from Find Matches."
                    : "Match Rejected — both profiles remain eligible for future matching."}
                </p>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
