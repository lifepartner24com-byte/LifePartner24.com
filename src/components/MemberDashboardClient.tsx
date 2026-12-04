"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PhoneCall, MailCheck, Pause, Play, ArrowRight, XCircle } from "lucide-react";
import type { MemberDashboardSummary } from "@/server/dal";
import { apiRequest, BRAND_CONTACT, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { ConfirmModal } from "./ConfirmModal";
import { FraudNoticeCard } from "./SiteChrome";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

const TIMELINE_MILESTONES = [
  { key: "Submitted", label: "Request Received" },
  { key: "DeskCallPending", label: "Desk Call" },
  { key: "ConsentVerified", label: "Consent Verified" },
  { key: "PaymentConfirmed", label: "Confirmed" },
  { key: "Stage2Open", label: "Stage 2 Biodata" },
  { key: "Active", label: "Active" },
  { key: "BothConsented", label: "Introduction" },
] as const;

function resolveMilestoneIndex(state: string | null): number {
  if (!state) return 0;
  if (state === "Called") return 1;
  if (state === "PaymentPending") return 2;
  if (state === "Approved") return 3;
  if (state === "Stage2Received" || state === "UnderReview") return 4;
  if (
    state === "MatchSuggested" ||
    state === "MemberInterested" ||
    state === "CounterpartyFlagged"
  ) {
    return 5;
  }
  if (state === "MeetingScheduled" || state === "Closed") return 6;
  const idx = TIMELINE_MILESTONES.findIndex((m) => m.key === state);
  return idx >= 0 ? idx : 0;
}

export function MemberDashboardClient({
  csrfToken,
  initialDashboard,
  accountPhoneLast4,
  emailVerifiedAt,
}: {
  csrfToken: string;
  initialDashboard: MemberDashboardSummary;
  accountPhoneLast4: string;
  emailVerifiedAt: number | null;
}) {
  const router = useRouter();
  const { pushToast } = useAppShell();
  const [dashboard, setDashboard] = useState(initialDashboard);
  const [withdrawTarget, setWithdrawTarget] = useState<{
    profileId: string;
    caseId: string;
    version: number;
    name: string;
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [emailDevUrl, setEmailDevUrl] = useState<string | null>(null);

  const requestCallback = async (profileId: string, caseId: string) => {
    setBusyId(caseId);
    try {
      await apiRequest(`/api/account/profiles/${profileId}/callback`, {
        method: "POST",
        csrfToken,
        body: {
          caseId,
        },
      });
      setDashboard((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.caseId === caseId ? { ...p, hasOpenCallback: true } : p,
        ),
      }));
      pushToast("Callback request sent to our registration desk.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not schedule callback.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const togglePause = async (profileId: string, paused: boolean) => {
    setBusyId(profileId);
    try {
      const res = await apiRequest<{ pausedAt: number | null }>(
        `/api/account/profiles/${profileId}/actions`,
        {
          method: "POST",
          csrfToken,
          body: { action: "pause", paused },
        },
      );
      setDashboard((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.profileId === profileId ? { ...p, pausedAt: res.pausedAt } : p,
        ),
      }));
      pushToast(paused ? "Profile paused." : "Profile resumed.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update pause status.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const confirmWithdraw = async () => {
    if (!withdrawTarget) return;
    setBusyId(withdrawTarget.caseId);
    try {
      await apiRequest(`/api/account/profiles/${withdrawTarget.profileId}/actions`, {
        method: "POST",
        csrfToken,
        body: {
          action: "withdraw",
          caseId: withdrawTarget.caseId,
          expectedVersion: withdrawTarget.version,
        },
      });
      setWithdrawTarget(null);
      pushToast("Case withdrawn.", "info");
      router.refresh();
      const updated = await apiRequest<MemberDashboardSummary>("/api/account/dashboard");
      setDashboard(updated);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not withdraw case.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const sendEmailVerification = async (e: FormEvent) => {
    e.preventDefault();
    setBusyId("email");
    try {
      const res = await apiRequest<{ devVerificationUrl?: string }>("/api/account/email/verify", {
        method: "POST",
        csrfToken,
        body: { email: emailInput },
      });
      setEmailDevUrl(res.devVerificationUrl ?? null);
      pushToast("Verification link prepared.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Email verification failed.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
            Account (Mobile ending ···{accountPhoneLast4})
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold">My Profiles & Cases</h1>
        </div>
        <Link
          href="/account/profiles/new"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--bg-surface)] hover:opacity-90"
        >
          <span>Register New Profile</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      <FraudNoticeCard compact />

      {dashboard.profiles.length === 0 ? (
        <EmptyStateCard
          title="No profile registered yet"
          description="Submit a short Stage 1 registration request for yourself or an adult family member so our registration desk can call you."
          actionHref="/account/profiles/new"
          actionLabel="Start Stage 1 Registration"
        />
      ) : (
        <div className="space-y-5">
          {dashboard.profiles.map((p) => {
            const currentIdx = resolveMilestoneIndex(p.caseState);
            const canEditStage2 =
              p.caseState &&
              ["Stage2Open", "Stage2Received", "UnderReview", "Active"].includes(p.caseState);
            const isClosed = p.caseState === "Closed" || !p.caseState;

            return (
              <section
                key={p.profileId}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="font-display text-2xl font-semibold">{p.subjectName}</h2>
                      {p.caseState ? <StatusBadge label={p.caseState} /> : null}
                      {p.pausedAt ? <StatusBadge label="Paused" /> : null}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      Reference: <span className="font-mono font-semibold">{p.refCode ?? "—"}</span> ·{" "}
                      Relationship: {p.relationship} · Updated {formatIstDateTime(p.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canEditStage2 ? (
                      <Link
                        href={`/account/profiles/${p.profileId}/biodata`}
                        className="inline-flex min-h-[38px] items-center rounded-xl bg-[var(--ink-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--bg-surface)]"
                      >
                        Stage 2 Biodata & Privacy
                      </Link>
                    ) : null}

                    {p.openSuggestionsCount > 0 ? (
                      <Link
                        href={`/account/suggestions?caseId=${encodeURIComponent(p.caseId ?? "")}`}
                        className="inline-flex min-h-[38px] items-center rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-4 py-1.5 text-xs font-semibold text-[var(--ink-primary)]"
                      >
                        View Suggestions ({p.openSuggestionsCount})
                      </Link>
                    ) : null}

                    {!isClosed && p.caseId ? (
                      <>
                        <button
                          type="button"
                          disabled={p.hasOpenCallback || busyId === p.caseId}
                          onClick={() => void requestCallback(p.profileId, p.caseId!)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                        >
                          <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{p.hasOpenCallback ? "Callback Open" : "Request Callback"}</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyId === p.profileId}
                          onClick={() => void togglePause(p.profileId, !p.pausedAt)}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3.5 py-1.5 text-xs font-semibold"
                        >
                          {p.pausedAt ? (
                            <>
                              <Play className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Resume</span>
                            </>
                          ) : (
                            <>
                              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Pause</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setWithdrawTarget({
                              profileId: p.profileId,
                              caseId: p.caseId!,
                              version: p.caseVersion ?? 1,
                              name: p.subjectName,
                            })
                          }
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--status-danger)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] hover:bg-red-500/10"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Withdraw</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>

                {/* Member Timeline */}
                <ol
                  aria-label="Case progress milestones"
                  className="mt-5 grid grid-cols-2 gap-2 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-4 lg:grid-cols-7"
                >
                  {TIMELINE_MILESTONES.map((step, idx) => {
                    const reached = idx <= currentIdx;
                    return (
                      <li
                        key={step.key}
                        className={`rounded-xl border px-3 py-2 text-xs ${
                          reached
                            ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] font-semibold text-[var(--ink-primary)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {idx + 1}. {step.label}
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      )}

      {/* Optional Email Verification Card (FR-024) */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <div className="flex items-start gap-3">
          <MailCheck className="mt-1 h-5 w-5 text-[var(--accent-gold-text)]" aria-hidden="true" />
          <div className="flex-1">
            <h2 className="font-display text-xl font-semibold">
              Optional Email Notices {emailVerifiedAt ? "(Verified)" : ""}
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Add and verify an email address if you want backup service notices. Verification uses
              a secure single-use link.
            </p>
            <form
              onSubmit={(e) => void sendEmailVerification(e)}
              className="mt-3 flex flex-wrap gap-2"
            >
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="name@example.com"
                className="min-w-[220px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={busyId === "email"}
                className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] disabled:opacity-50"
              >
                {emailVerifiedAt ? "Update & Verify Email" : "Send Verification Link"}
              </button>
            </form>
            {emailDevUrl ? (
              <p className="mt-2 text-xs font-mono text-[var(--ink-secondary)]">
                Dev link:{" "}
                <a href={emailDevUrl} className="underline">
                  {emailDevUrl}
                </a>
              </p>
            ) : null}
          </div>
        </div>
      </section>

      <p className="text-xs text-[var(--ink-muted)]">{BRAND_CONTACT.selfDeclaredAgeNotice}</p>

      <ConfirmModal
        open={Boolean(withdrawTarget)}
        title="Withdraw Matrimony Case?"
        description={`Withdrawing "${withdrawTarget?.name ?? ""}" will close the active case permanently.`}
        confirmLabel="Withdraw Case"
        confirmTone="danger"
        isBusy={Boolean(withdrawTarget && busyId === withdrawTarget.caseId)}
        onConfirm={() => void confirmWithdraw()}
        onCancel={() => setWithdrawTarget(null)}
      />
    </div>
  );
}
