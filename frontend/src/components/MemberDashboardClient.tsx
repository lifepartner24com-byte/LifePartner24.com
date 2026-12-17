"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  Lock,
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

const PROFILE_MILESTONES = [
  { key: "Submitted", label: "Biodata Submitted" },
  { key: "Verification", label: "Verification & Payment" },
  { key: "Active", label: "Verified & Active" },
] as const;

const MATCH_MILESTONES = [
  { key: "Search", label: "Search for Matches" },
  { key: "Like", label: "Like a Person" },
  { key: "Confirmed", label: "Match Confirmed" },
] as const;

function resolveProfileMilestoneIndex(
  state: string | null,
  closedOutcome?: string | null,
): number {
  if (!state || state === "Submitted") return 0;
  if (
    [
      "DeskCallPending",
      "Called",
      "ConsentVerified",
      "PaymentPending",
      "PaymentConfirmed",
      "Approved",
      "Stage2Open",
      "Stage2Received",
      "UnderReview",
    ].includes(state)
  ) {
    return 1;
  }
  if (
    [
      "Active",
      "MatchSuggested",
      "MemberInterested",
      "CounterpartyFlagged",
      "BothConsented",
      "MeetingScheduled",
    ].includes(state) ||
    (state === "Closed" && closedOutcome === "Matched")
  ) {
    return 3; // All 3 profile setup steps completed
  }
  return 0;
}

function resolveMatchMilestoneIndex(
  state: string | null,
  closedOutcome?: string | null,
  hasLikedMatch?: boolean,
  hasMutualMatch?: boolean,
): number {
  if (state === "Closed" && closedOutcome === "Matched") return 3; // All 3 match steps completed
  const activeMatchingStates = new Set([
    "Active",
    "MatchSuggested",
    "MemberInterested",
    "CounterpartyFlagged",
    "BothConsented",
    "MeetingScheduled",
  ]);
  if (!state || !activeMatchingStates.has(state)) return -1;
  if (hasMutualMatch || state === "BothConsented" || state === "MeetingScheduled") return 2;
  if (hasLikedMatch || state === "MemberInterested") return 1;
  return 0;
}

export function MemberDashboardClient({
  csrfToken,
  initialDashboard,
  fullName,
  email,
  accountPhoneLast4,
  accountPhoneE164,
}: {
  csrfToken: string;
  initialDashboard: MemberDashboardSummary;
  fullName: string;
  email: string | null;
  accountPhoneLast4: string;
  accountPhoneE164?: string;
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

  const canBrowseMatches = dashboard.profiles.some(
    (p) =>
      p.caseState &&
      [
        "Active",
        "MatchSuggested",
        "MemberInterested",
        "CounterpartyFlagged",
        "BothConsented",
        "MeetingScheduled",
      ].includes(p.caseState),
  );
  const isMatchConfirmed = dashboard.profiles.some(
    (p) => p.caseState === "Closed" && p.closedOutcome === "Matched",
  );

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
    <div className="relative z-10 space-y-4 sm:space-y-6">
      <header className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#232229] p-4 text-white shadow-[var(--shadow-elevated)] sm:p-8">
        <Image
          src="/images/member-portal-banner.jpg"
          alt="Warm Indian heritage courtyard"
          fill
          priority
          quality={85}
          sizes="(min-width: 1024px) 960px, 100vw"
          className="object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#19181f]/90 via-[#19181f]/75 to-[#19181f]/35"
        />
        <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.18em] text-[#ded1a3] uppercase">
              Welcome back
            </p>
            <h1 className="mt-1 !text-2xl !text-white sm:!text-3xl">{fullName || "Member Dashboard"}</h1>
            <p className="mt-1 text-xs text-white/80 sm:text-sm">
              {email ? `${email} · ` : ""}
              {accountPhoneE164 && !accountPhoneE164.startsWith("pending-google-")
                ? accountPhoneE164
                : accountPhoneLast4 === "----"
                  ? "Mobile not added yet"
                  : `Mobile ending ••••${accountPhoneLast4}`}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
            <Link
              href="/account/settings"
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/20 sm:min-h-[40px] sm:gap-2 sm:px-4"
            >
              <Settings className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
              <span className="truncate">Settings</span>
            </Link>
            <Link href="/account/profiles/new" className="lp-btn lp-btn-primary lp-btn-sm !min-h-[38px] justify-center !px-3 sm:!min-h-[40px] sm:!px-4">
              <span className="truncate">{dashboard.profiles.length > 0 ? "My Biodata" : "Fill Biodata"}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
            </Link>
          </div>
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
            const profileIdx = resolveProfileMilestoneIndex(p.caseState, p.closedOutcome);
            const matchIdx = resolveMatchMilestoneIndex(
              p.caseState,
              p.closedOutcome,
              p.hasLikedMatch,
              p.hasMutualMatch,
            );
            const isClosed = p.caseState === "Closed" || !p.caseState;
            const isVerified = Boolean(
              p.caseState &&
                [
                  "Active",
                  "MatchSuggested",
                  "MemberInterested",
                  "CounterpartyFlagged",
                  "BothConsented",
                  "MeetingScheduled",
                ].includes(p.caseState),
            );

            return (
              <section key={p.profileId} className="lp-card p-4 sm:p-7">
                <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="!text-xl sm:!text-2xl">{p.subjectName}</h2>
                      <StatusBadge
                        label={
                          isVerified
                            ? "Verified & Active"
                            : isClosed
                              ? p.closedOutcome || "Closed"
                              : "Pending Verification"
                        }
                      />
                      {p.pausedAt ? <StatusBadge label="Paused" /> : null}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      Matrimony ID: <span className="font-mono font-semibold">{p.refCode ?? "—"}</span> ·{" "}
                      For: <span className="capitalize">{p.relationship}</span> · Updated{" "}
                      {formatIstDateTime(p.updatedAt)}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!isClosed ? (
                      <Link
                        href="/account/profiles/new"
                        className="lp-btn lp-btn-primary lp-btn-sm"
                      >
                        <span>View &amp; Edit Biodata</span>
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
                <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 sm:mt-5 sm:p-4">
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

                {/* Single Contextual Progress Stepper: Profile Progress until Verified, then Match Confirmation Progress */}
                {profileIdx < PROFILE_MILESTONES.length ? (
                  <div className="mt-5">
                    <div className="mb-3 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        Profile Progress
                      </span>
                      <span className="text-[11px] font-medium text-[var(--accent-gold-text)]">
                        In Progress
                      </span>
                    </div>
                    <ol
                      aria-label="Profile progress milestones"
                      className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-2"
                    >
                      {PROFILE_MILESTONES.map((step, idx) => {
                        const completed = idx < profileIdx;
                        const current = idx === profileIdx;
                        const reached = idx <= profileIdx;
                        return (
                          <li
                            key={step.key}
                            className="flex min-w-0 items-center gap-2 sm:flex-col sm:items-start sm:gap-1.5"
                          >
                            <div className="flex items-center gap-2 sm:w-full">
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
                              {idx < PROFILE_MILESTONES.length - 1 ? (
                                <span
                                  aria-hidden="true"
                                  className={`hidden h-0.5 flex-1 rounded-full sm:block ${
                                    idx < profileIdx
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
                  </div>
                ) : (
                  <div className="mt-5">
                    <div className="mb-3 flex items-center justify-between text-xs">
                      <span className="font-semibold text-[var(--ink-primary)]">
                        Match Confirmation Progress
                      </span>
                      <span className="text-[11px] font-medium text-[var(--accent-gold-text)]">
                        {matchIdx >= MATCH_MILESTONES.length ? "Completed" : "In Progress"}
                      </span>
                    </div>
                    <ol
                      aria-label="Match confirmation progress milestones"
                      className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:gap-2"
                    >
                      {MATCH_MILESTONES.map((step, idx) => {
                        const completed = matchIdx >= 0 && idx < matchIdx;
                        const current = matchIdx >= 0 && idx === matchIdx;
                        const reached = matchIdx >= 0 && idx <= matchIdx;
                        return (
                          <li
                            key={step.key}
                            className="flex min-w-0 items-center gap-2 sm:flex-col sm:items-start sm:gap-1.5"
                          >
                            <div className="flex items-center gap-2 sm:w-full">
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
                              {idx < MATCH_MILESTONES.length - 1 ? (
                                <span
                                  aria-hidden="true"
                                  className={`hidden h-0.5 flex-1 rounded-full sm:block ${
                                    matchIdx >= 0 && idx < matchIdx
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
                  </div>
                )}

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

      <div className="grid gap-4 sm:grid-cols-3">
        <Link
          href="/account/profiles/new"
          className="lp-card group flex flex-col justify-between p-5 transition hover:border-[var(--accent-gold)]"
        >
          <div>
            <p className="lp-eyebrow">Profile &amp; Biodata</p>
            <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--ink-primary)]">
              Update Details &amp; Photos
            </h3>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Keep your education, family details, and photographs up to date.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold-text)] group-hover:underline">
            <span>Open Profile</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </Link>

        {canBrowseMatches ? (
          <Link
            href="/account/suggestions"
            className="lp-card group flex flex-col justify-between p-5 transition hover:border-[var(--accent-gold)]"
          >
            <div>
              <p className="lp-eyebrow">Matchmaking</p>
              <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--ink-primary)]">
                Find Matches
              </h3>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                Browse verified profiles, filter by preferences, and respond to interests.
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold-text)] group-hover:underline">
              <span>Browse Matches</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
          </Link>
        ) : (
          <div
            aria-disabled="true"
            className="lp-card flex cursor-not-allowed flex-col justify-between p-5 opacity-70"
          >
            <div>
              <p className="lp-eyebrow">Matchmaking</p>
              <h3 className="mt-1.5 flex items-center gap-2 font-display text-lg font-semibold text-[var(--ink-primary)]">
                <span>Find Matches</span>
                <Lock className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
              </h3>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                {isMatchConfirmed
                  ? "Congratulations! Your match is confirmed and Find Matches is now closed."
                  : "Unlocks automatically once our team reviews and approves your Biodata."}
              </p>
            </div>
            <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isMatchConfirmed ? "Match Confirmed" : "Pending Admin Approval"}</span>
            </span>
          </div>
        )}

        <Link
          href="/account/notifications"
          className="lp-card group flex flex-col justify-between p-5 transition hover:border-[var(--accent-gold)]"
        >
          <div>
            <p className="lp-eyebrow">Updates</p>
            <h3 className="mt-1.5 font-display text-lg font-semibold text-[var(--ink-primary)]">
              Notifications{" "}
              {dashboard.unreadNotificationsCount > 0 ? (
                <span className="ml-1 inline-flex rounded-full bg-[var(--accent-pink)] px-2 py-0.5 text-[10px] font-semibold text-white align-middle">
                  {dashboard.unreadNotificationsCount} new
                </span>
              ) : null}
            </h3>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              View admin updates, biodata requests, and incoming interest alerts.
            </p>
          </div>
          <span className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold-text)] group-hover:underline">
            <span>View Alerts</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </Link>
      </div>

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
