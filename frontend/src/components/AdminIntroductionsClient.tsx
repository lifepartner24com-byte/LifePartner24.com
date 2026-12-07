"use client";

import { useState, type FormEvent } from "react";
import type { StaffIntroductionItem } from "@/lib/contracts";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type IntroItem = StaffIntroductionItem;

export function AdminIntroductionsClient({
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
    const res = await apiRequest<{ introductions: IntroItem[] }>("/api/admin/introductions");
    setItems(res.introductions);
  };

  const shareDetails = async (e: FormEvent) => {
    e.preventDefault();
    if (!shareIntroId) return;
    setBusy(true);
    try {
      await apiRequest("/api/admin/introductions", {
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
      await apiRequest("/api/admin/introductions", {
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
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <p className="lp-eyebrow">Matchmaking Coordination</p>
        <h1 className="mt-1 !text-3xl">Introductions Queue</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Counterparty contact details require verified mutual consent IDs for both families before
          sharing.
        </p>
      </header>

      {items.length === 0 ? (
        <EmptyStateCard
          title="No active introductions"
          description="Member interests and consented introductions appear here."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((intro) => (
            <section key={intro.id} className="lp-card flex flex-col justify-between p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="font-mono text-xs font-semibold text-[var(--ink-primary)]">
                    Intro {intro.id.slice(0, 10)}
                  </span>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    Updated {formatIstDateTime(intro.updatedAt)}
                  </p>
                </div>
                <StatusBadge label={intro.state} />
              </div>

              <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3.5">
                {["flagged", "b_contacted", "consented"].includes(intro.state) ? (
                  <button
                    type="button"
                    onClick={() => setShareIntroId(intro.id)}
                    className="lp-btn lp-btn-primary lp-btn-sm"
                  >
                    Share Details (Requires Both Consent IDs)
                  </button>
                ) : null}
                {["consented", "shared", "meeting"].includes(intro.state) ? (
                  <button
                    type="button"
                    onClick={() => setScheduleIntroId(intro.id)}
                    className="lp-btn lp-btn-quiet lp-btn-sm"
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
          className="lp-card space-y-4 border-[var(--accent-gold)] p-6"
        >
          <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
            Verify Both Share Consents
          </h2>
          <div className="grid gap-4 text-xs sm:grid-cols-2">
            <label className="lp-label block">
              Party A Consent Record ID
              <input
                type="text"
                required
                value={aConsentId}
                onChange={(e) => setAConsentId(e.target.value)}
                className="lp-input mt-1 font-mono"
              />
            </label>
            <label className="lp-label block">
              Party B Consent Record ID
              <input
                type="text"
                required
                value={bConsentId}
                onChange={(e) => setBConsentId(e.target.value)}
                className="lp-input mt-1 font-mono"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="lp-btn lp-btn-primary lp-btn-sm">
              Confirm Mutual Consent &amp; Share
            </button>
            <button
              type="button"
              onClick={() => setShareIntroId(null)}
              className="lp-btn lp-btn-quiet lp-btn-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {scheduleIntroId ? (
        <form
          onSubmit={(e) => void schedule(e)}
          className="lp-card space-y-4 border-[var(--accent-gold)] p-6"
        >
          <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
            Schedule Meeting
          </h2>
          <div className="grid gap-4 text-xs sm:grid-cols-2">
            <label className="lp-label block">
              Mode
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as typeof mode)}
                className="lp-input mt-1"
              >
                <option value="office">Office Desk</option>
                <option value="other_venue">Family Venue</option>
                <option value="video">Video Call</option>
                <option value="phone">Phone Call</option>
              </select>
            </label>
            <label className="lp-label block">
              Venue / Schedule Note
              <input
                type="text"
                value={locationNote}
                onChange={(e) => setLocationNote(e.target.value)}
                className="lp-input mt-1"
              />
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="lp-btn lp-btn-primary lp-btn-sm">
              Save Meeting (+24h default)
            </button>
            <button
              type="button"
              onClick={() => setScheduleIntroId(null)}
              className="lp-btn lp-btn-quiet lp-btn-sm"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
