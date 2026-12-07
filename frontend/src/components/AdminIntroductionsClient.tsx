"use client";

import { useState, type FormEvent } from "react";
import type { AdminMatchRequestRow, StaffIntroductionItem } from "@/lib/contracts";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type IntroItem = StaffIntroductionItem;

export function AdminIntroductionsClient({
  csrfToken,
  initialItems,
  initialMatchRequests = [],
}: {
  csrfToken: string;
  initialItems: IntroItem[];
  initialMatchRequests?: AdminMatchRequestRow[];
}) {
  const { pushToast } = useAppShell();
  const [items, setItems] = useState(initialItems);
  const [matchRequests, setMatchRequests] = useState(initialMatchRequests);
  const [shareIntroId, setShareIntroId] = useState<string | null>(null);
  const [aConsentId, setAConsentId] = useState("");
  const [bConsentId, setBConsentId] = useState("");
  const [scheduleIntroId, setScheduleIntroId] = useState<string | null>(null);
  const [mode, setMode] = useState<"office" | "other_venue" | "video" | "phone">("office");
  const [locationNote, setLocationNote] = useState("");
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const res = await apiRequest<{
      introductions: IntroItem[];
      matchRequests?: AdminMatchRequestRow[];
    }>("/api/admin/introductions");
    setItems(res.introductions);
    if (res.matchRequests) setMatchRequests(res.matchRequests);
  };

  const sendInterestNotification = async (requestId: string) => {
    setBusy(true);
    try {
      await apiRequest("/api/admin/introductions", {
        method: "POST",
        csrfToken,
        body: { action: "send_interest_notification", requestId },
      });
      await reload();
      pushToast("Interest notification sent to selected member.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not send notification.", "error");
    } finally {
      setBusy(false);
    }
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
        <h1 className="mt-1 !text-3xl">Match Requests &amp; Introductions</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Review member Like/Accept requests, send interest notifications, and schedule office
          visits upon mutual acceptance.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold tracking-[0.16em] text-[var(--ink-muted)] uppercase">
          Member Match Requests ({matchRequests.length})
        </h2>
        {matchRequests.length === 0 ? (
          <EmptyStateCard
            title="No match requests yet"
            description="When approved members click Like or Accept on a profile, requests appear here."
          />
        ) : (
          <div className="lp-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Interested Member
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Selected Member
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Action
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Date &amp; Time
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {matchRequests.map((req) => (
                    <tr key={req.requestId} className="align-middle">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--ink-primary)]">{req.fromName}</p>
                        <p className="font-mono text-[11px] text-[var(--accent-gold-text)]">
                          {req.fromRefCode}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--ink-primary)]">{req.toName}</p>
                        <p className="font-mono text-[11px] text-[var(--accent-gold-text)]">
                          {req.toRefCode}
                        </p>
                      </td>
                      <td className="px-4 py-3 capitalize font-medium text-[var(--ink-primary)]">
                        {req.actionType}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[var(--ink-muted)]">
                        {formatIstDateTime(req.createdAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge label={req.status} />
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {req.status === "requested" ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void sendInterestNotification(req.requestId)}
                            className="lp-btn lp-btn-primary lp-btn-sm !min-h-[30px] !px-3 !text-[11px]"
                          >
                            Send Interest Notification
                          </button>
                        ) : (
                          <span className="text-[11px] text-[var(--ink-muted)]">
                            {req.sentAt ? `Sent ${formatIstDateTime(req.sentAt)}` : "Processed"}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-xs font-semibold tracking-[0.16em] text-[var(--ink-muted)] uppercase">
          Mutual Acceptance &amp; Introductions ({items.length})
        </h2>
        {items.length === 0 ? (
          <EmptyStateCard
            title="No mutual acceptances yet"
            description="Mutual acceptances appear here to schedule office visits."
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
                      Share Details (Mutual Consent)
                    </button>
                  ) : null}
                  {["consented", "shared", "meeting"].includes(intro.state) ? (
                    <button
                      type="button"
                      onClick={() => setScheduleIntroId(intro.id)}
                      className="lp-btn lp-btn-quiet lp-btn-sm"
                    >
                      Schedule Office Visit
                    </button>
                  ) : null}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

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
