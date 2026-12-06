"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe, Pause, PhoneCall, Play, Settings, XCircle } from "lucide-react";
import type { MemberDashboardSummary } from "@/lib/contracts";
import { apiRequest, BRAND_CONTACT, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { ConfirmModal } from "./ConfirmModal";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

const TIMELINE_MILESTONES = [
  { key: "Submitted", label: "Submitted" },
  { key: "DeskCallPending", label: "Verification Call" },
  { key: "ConsentVerified", label: "Consent Verified" },
  { key: "PaymentConfirmed", label: "Confirmed" },
  { key: "Stage2Open", label: "Biodata" },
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
  fullName,
  email,
  accountPhoneLast4,
}: {
  csrfToken: string;
  initialDashboard: MemberDashboardSummary;
  fullName: string;
  email: string | null;
  accountPhoneLast4: string;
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

  const requestCallback = async (profileId: string, caseId: string) => {
    setBusyId(caseId);
    try {
      await apiRequest(`/api/account/profiles/${profileId}/callback`, {
        method: "POST",
        csrfToken,
        body: { caseId },
      });
      setDashboard((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) =>
          p.caseId === caseId ? { ...p, hasOpenCallback: true } : p,
        ),
      }));
      pushToast("Callback request recorded.", "success");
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
      pushToast("Profile case withdrawn.", "info");
      router.refresh();
      const updated = await apiRequest<MemberDashboardSummary>("/api/account/dashboard");
      setDashboard(updated);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not withdraw case.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <section className="lp-card flex flex-col justify-between gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
        <div>
          <p className="lp-eyebrow">Welcome back</p>
          <h1 className="mt-1 !text-3xl">{fullName || "Member Dashboard"}</h1>
          <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">
            {email ? `${email} · ` : ""}Mobile ending ••••{accountPhoneLast4}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/account/settings" className="lp-btn lp-btn-secondary lp-btn-sm">
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span>Account Settings</span>
          </Link>
          <Link href="/account/profiles/new" className="lp-btn lp-btn-primary lp-btn-sm">
            <span>New Profile</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>

      {dashboard.profiles.length === 0 ? (
        <EmptyStateCard
          title="Complete your first matrimonial profile"
          description="Submit your basic details so our team can verify your profile and open Stage 2 biodata, photos, and match preferences."
          actionHref="/account/profiles/new"
          actionLabel="Create Matrimonial Profile"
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
              <section key={p.profileId} className="lp-card p-6 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="!text-2xl">{p.subjectName}</h2>
                      {p.caseState ? <StatusBadge label={p.caseState} /> : null}
                      {p.pausedAt ? <StatusBadge label="Paused" /> : null}
                      {p.showcasePublic ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent-gold-text)]">
                          <Globe className="h-3 w-3" aria-hidden="true" />
                          Featured Opt-In
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      Reference: <span className="font-mono font-semibold">{p.refCode ?? "—"}</span> ·{" "}
                      For: <span className="capitalize">{p.relationship}</span> · Updated{" "}
                      {formatIstDateTime(p.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canEditStage2 ? (
                      <Link
                        href={`/account/profiles/${p.profileId}/biodata`}
                        className="lp-btn lp-btn-primary lp-btn-sm"
                      >
                        Biodata, Photos &amp; Privacy
                      </Link>
                    ) : null}

                    {p.openSuggestionsCount > 0 ? (
                      <Link
                        href={`/account/suggestions?caseId=${encodeURIComponent(p.caseId ?? "")}`}
                        className="lp-btn lp-btn-secondary lp-btn-sm"
                      >
                        Match Suggestions ({p.openSuggestionsCount})
                      </Link>
                    ) : null}

                    {!isClosed && p.caseId ? (
                      <>
                        <button
                          type="button"
                          disabled={p.hasOpenCallback || busyId === p.caseId}
                          onClick={() => void requestCallback(p.profileId, p.caseId!)}
                          className="lp-btn lp-btn-quiet lp-btn-sm"
                        >
                          <PhoneCall className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{p.hasOpenCallback ? "Callback Requested" : "Request Callback"}</span>
                        </button>

                        <button
                          type="button"
                          disabled={busyId === p.profileId}
                          onClick={() => void togglePause(p.profileId, !p.pausedAt)}
                          className="lp-btn lp-btn-quiet lp-btn-sm"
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
                          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-[var(--status-danger)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] hover:bg-red-500/10"
                        >
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Withdraw</span>
                        </button>
                      </>
                    ) : null}
                  </div>
                </div>

                {/* Profile Completion Indicator */}
                <div className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      Profile Completion
                    </span>
                    <span className="font-semibold text-[var(--accent-gold-text)]">
                      {p.completionPercent}%
                    </span>
                  </div>
                  <progress
                    value={p.completionPercent}
                    max={100}
                    aria-label={`Profile completion for ${p.subjectName}`}
                    className="mt-2 h-2 w-full overflow-hidden rounded-full"
                  />
                </div>

                {/* Milestone Timeline */}
                <ol
                  aria-label="Profile progress milestones"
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

      <p className="text-xs text-[var(--ink-muted)]">{BRAND_CONTACT.selfDeclaredAgeNotice}</p>

      <ConfirmModal
        open={Boolean(withdrawTarget)}
        title="Withdraw Matrimony Profile?"
        description={`Withdrawing "${withdrawTarget?.name ?? ""}" will close this active profile permanently.`}
        confirmLabel="Withdraw"
        confirmTone="danger"
        isBusy={Boolean(withdrawTarget && busyId === withdrawTarget.caseId)}
        onConfirm={() => void confirmWithdraw()}
        onCancel={() => setWithdrawTarget(null)}
      />
    </div>
  );
}
