"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Pause,
  Play,
  Settings,
  XCircle,
} from "lucide-react";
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
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-center">
        <div>
          <p className="lp-eyebrow">Welcome back</p>
          <h1 className="mt-1 !text-3xl">{fullName || "Member Dashboard"}</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {email ? `${email} · ` : ""}Mobile ending ••••{accountPhoneLast4}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/account/settings" className="lp-btn lp-btn-quiet lp-btn-sm">
            <Settings className="h-4 w-4" aria-hidden="true" />
            <span>Account Settings</span>
          </Link>
          <Link href="/account/profiles/new" className="lp-btn lp-btn-primary lp-btn-sm">
            <span>{dashboard.profiles.length > 0 ? "My Profile" : "Create Profile"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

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
                        <span>Edit Profile &amp; Biodata</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
                  </div>
                </div>

                {/* Profile Completion Bar */}
                <div className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      Profile Completion
                    </span>
                    <span className="font-semibold text-[var(--accent-gold-text)] tabular-nums">
                      {p.completionPercent}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={p.completionPercent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`Profile completion for ${p.subjectName}`}
                    className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--border-subtle)]"
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[var(--accent-gold)] to-[var(--accent-pink)] transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, p.completionPercent))}%` }}
                    />
                  </div>
                </div>

                {/* Connected Milestone Stepper */}
                <ol
                  aria-label="Profile progress milestones"
                  className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
                >
                  {TIMELINE_MILESTONES.map((step, idx) => {
                    const completed = idx < currentIdx;
                    const current = idx === currentIdx;
                    const reached = idx <= currentIdx;
                    return (
                      <li key={step.key} className="flex items-center gap-2 lg:flex-col lg:items-start lg:gap-1.5">
                        <div className="flex items-center gap-2 lg:w-full">
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold transition ${
                              completed
                                ? "bg-[var(--accent-gold)] text-white"
                                : current
                                  ? "bg-[var(--accent-pink)] text-white ring-4 ring-[var(--accent-pink)]/15"
                                  : "border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)]"
                            }`}
                          >
                            {completed ? (
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            ) : (
                              idx + 1
                            )}
                          </span>
                          {idx < TIMELINE_MILESTONES.length - 1 ? (
                            <span
                              aria-hidden="true"
                              className={`hidden h-0.5 flex-1 rounded-full lg:block ${
                                idx < currentIdx
                                  ? "bg-[var(--accent-gold)]"
                                  : "bg-[var(--border-subtle)]"
                              }`}
                            />
                          ) : null}
                        </div>
                        <span
                          className={`text-[11px] leading-tight ${
                            reached
                              ? "font-semibold text-[var(--ink-primary)]"
                              : "text-[var(--ink-muted)]"
                          }`}
                        >
                          {step.label}
                        </span>
                      </li>
                    );
                  })}
                </ol>

                {!isClosed && p.caseId ? (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4">
                    <div className="flex flex-wrap items-center gap-2">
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
                    </div>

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
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[var(--status-danger)]/35 px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] transition hover:bg-red-500/10"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Withdraw</span>
                    </button>
                  </div>
                ) : null}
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
