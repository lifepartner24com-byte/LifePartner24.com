"use client";

import { useState, type FormEvent } from "react";
import type { listStaffIntroductionsQueue } from "@/server/dal";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type IntroItem = ReturnType<typeof listStaffIntroductionsQueue>[number];

export function DeskIntroductionsClient({
  csrfToken,
  initialItems,
}: {
  csrfToken: string;
  initialItems: IntroItem[];
}) {
  const { pushToast } = useAppShell();
  const [items, setItems] = useState(initialItems);
  const [shareIntroId, setShareIntroId] = useState<string | null>(null);
  const [aConsentId, setAConsentId] = useState("");
  const [bConsentId, setBConsentId] = useState("");
  const [scheduleIntroId, setScheduleIntroId] = useState<string | null>(null);
  const [mode, setMode] = useState<"office" | "other_venue" | "video" | "phone">("office");
  const [locationNote, setLocationNote] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const res = await apiRequest<{ introductions: IntroItem[] }>("/api/desk/introductions");
    setItems(res.introductions);
  };

  const shareDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!shareIntroId) return;
    setBusy(true);
    try {
      await apiRequest("/api/desk/introductions", {
        method: "POST",
        csrfToken,
        body: {
          action: "share_details",
          introductionId: shareIntroId,
          aConsentId,
          bConsentId,
        },
      });
      setShareIntroId(null);
      setAConsentId("");
      setBConsentId("");
      await reload();
      pushToast("Mutual details shared (both consents verified).", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not share details.", "error");
    } finally {
      setBusy(false);
    }
  };

  const schedule = async (e: FormEvent) => {
    e.preventDefault();
    if (!scheduleIntroId) return;
    setBusy(true);
    try {
      await apiRequest("/api/desk/introductions", {
        method: "POST",
        csrfToken,
        body: {
          action: "schedule_meeting",
          introductionId: scheduleIntroId,
          scheduledAt: Date.now() + 24 * 60 * 60 * 1000,
          mode,
          locationNote: locationNote || null,
        },
      });
      setScheduleIntroId(null);
      setLocationNote("");
      await reload();
      pushToast("Meeting scheduled.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not schedule meeting.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h1 className="font-display text-3xl font-semibold">Introductions Queue</h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Counterparty contact details require logged mutual consent IDs for both parties before sharing.
        </p>
      </header>

      {items.length === 0 ? (
        <EmptyStateCard
          title="No active introductions"
          description="Flagged member interests and consented introductions appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((intro) => (
            <section
              key={intro.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-semibold">Intro {intro.id.slice(0, 10)}</span>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Updated {formatIstDateTime(intro.updatedAt)}
                  </p>
                </div>
                <StatusBadge label={intro.state} />
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {["flagged", "b_contacted", "consented"].includes(intro.state) ? (
                  <button
                    type="button"
                    onClick={() => setShareIntroId(intro.id)}
                    className="rounded-xl bg-[var(--ink-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--bg-surface)]"
                  >
                    Share Details (Requires Both Consent IDs)
                  </button>
                ) : null}
                {["consented", "shared", "meeting"].includes(intro.state) ? (
                  <button
                    type="button"
                    onClick={() => setScheduleIntroId(intro.id)}
                    className="rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-3.5 py-1.5 text-xs font-semibold"
                  >
                    Schedule Meeting
                  </button>
                ) : null}
              </div>
            </section>
          ))}
        </div>
      )}

      {shareIntroId ? (
        <form
          onSubmit={(e) => void shareDetails(e)}
          className="space-y-3 rounded-2xl border border-[var(--accent-gold)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
        >
          <h2 className="font-display text-xl font-semibold">Verify Both Share Consents</h2>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <label className="block">
              Party A Consent Record ID
              <input
                type="text"
                required
                value={aConsentId}
                onChange={(e) => setAConsentId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono"
              />
            </label>
            <label className="block">
              Party B Consent Record ID
              <input
                type="text"
                required
                value={bConsentId}
                onChange={(e) => setBConsentId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
            >
              Confirm Mutual Consent & Share
            </button>
            <button
              type="button"
              onClick={() => setShareIntroId(null)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {scheduleIntroId ? (
        <form
          onSubmit={(e) => void schedule(e)}
          className="space-y-3 rounded-2xl border border-[var(--accent-gold)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
        >
          <h2 className="font-display text-xl font-semibold">Schedule Meeting</h2>
          <div className="grid gap-3 sm:grid-cols-2 text-xs">
            <label className="block">
              Mode
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as typeof mode)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
              >
                <option value="office">Vidya Nagar Office</option>
                <option value="other_venue">Family Venue</option>
                <option value="video">Video Call</option>
                <option value="phone">Phone Call</option>
              </select>
            </label>
            <label className="block">
              Venue / Schedule Note
              <input
                type="text"
                value={locationNote}
                onChange={(e) => setLocationNote(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
              />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
            >
              Save Meeting (+24h default)
            </button>
            <button
              type="button"
              onClick={() => setScheduleIntroId(null)}
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
