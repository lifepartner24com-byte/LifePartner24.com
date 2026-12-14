import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock } from "lucide-react";
import { MemberShell } from "@/components/MemberShell";
import { Stage1IntakeWizard } from "@/components/Stage1IntakeWizard";
import { Stage2BiodataClient } from "@/components/Stage2BiodataClient";
import { StatusBadge } from "@/components/UiPrimitives";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";
import type {
  MemberDashboardSummary,
  MemberProfileDetail,
  PublicLookupItem,
} from "@/lib/contracts";

export const dynamic = "force-dynamic";

const STAGE2_UNLOCKED_STATES = new Set([
  "Stage2Open",
  "Stage2Received",
  "UnderReview",
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
]);

export default async function ProfilePage() {
  let overviewRes: {
    csrfToken: string;
    dashboard: MemberDashboardSummary;
  };
  let lookupsRes: { lookups: Record<string, PublicLookupItem[]> };
  try {
    [overviewRes, lookupsRes] = await Promise.all([
      fetchBackendSsr<{
        csrfToken: string;
        dashboard: MemberDashboardSummary;
      }>("/api/internal/ssr/account/overview"),
      fetchBackendSsr<{ lookups: Record<string, PublicLookupItem[]> }>("/api/lookups"),
    ]);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account/profiles/new");
    }
    throw err;
  }

  const existingProfile = overviewRes.dashboard.profiles[0] ?? null;

  if (existingProfile) {
    const detailRes = await fetchBackendSsr<{ detail: MemberProfileDetail }>(
      `/api/internal/ssr/account/profiles/${encodeURIComponent(existingProfile.profileId)}/biodata`,
    );
    const caseState = detailRes.detail.caseInfo?.state ?? existingProfile.caseState ?? "Submitted";
    const stage2Unlocked = STAGE2_UNLOCKED_STATES.has(caseState);

    return (
      <MemberShell
        csrfToken={overviewRes.csrfToken}
        unreadNotifications={overviewRes.dashboard.unreadNotificationsCount}
      >
        {stage2Unlocked ? (
          <Stage2BiodataClient
            csrfToken={overviewRes.csrfToken}
            detail={detailRes.detail}
            lookups={lookupsRes.lookups}
          />
        ) : (
          <div className="space-y-6">
            <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
              <div>
                <p className="lp-eyebrow">My Profile</p>
                <h1 className="mt-1 !text-3xl">{detailRes.detail.profile.subjectName}</h1>
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  Reference:{" "}
                  <span className="font-mono font-semibold text-[var(--ink-primary)]">
                    {detailRes.detail.caseInfo?.refCode ?? existingProfile.refCode ?? "—"}
                  </span>
                </p>
              </div>
              <StatusBadge label={caseState} />
            </header>

            <div className="flex items-start gap-3 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]/50 p-4 text-sm text-[var(--ink-primary)]">
              <Clock
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                aria-hidden="true"
              />
              <div>
                <p className="font-semibold">Awaiting Verification Call</p>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
                  Your Stage 1 profile has been submitted. Detailed biodata editing, photo uploads,
                  and match preferences will unlock once our advisor desk completes your
                  verification call.
                </p>
              </div>
            </div>

            <section className="lp-card p-6">
              <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
                Submitted Profile Summary
              </h2>
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-xs text-[var(--ink-muted)]">Profile For</dt>
                  <dd className="mt-0.5 font-medium capitalize text-[var(--ink-primary)]">
                    {detailRes.detail.profile.relationship}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-muted)]">Gender</dt>
                  <dd className="mt-0.5 font-medium capitalize text-[var(--ink-primary)]">
                    {detailRes.detail.profile.gender}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-muted)]">Date of Birth</dt>
                  <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {detailRes.detail.profile.dobIso}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-muted)]">Marital Status</dt>
                  <dd className="mt-0.5 font-medium capitalize text-[var(--ink-primary)]">
                    {detailRes.detail.profile.maritalStatus.replaceAll("_", " ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-muted)]">Education</dt>
                  <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {detailRes.detail.profile.educationSummary || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--ink-muted)]">Occupation</dt>
                  <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {detailRes.detail.profile.occupationSummary || "—"}
                  </dd>
                </div>
              </dl>

              <div className="mt-6 flex flex-wrap gap-2.5 border-t border-[var(--border-subtle)] pt-4">
                <Link href="/account" className="lp-btn lp-btn-quiet lp-btn-sm">
                  Back to Overview
                </Link>
              </div>
            </section>
          </div>
        )}
      </MemberShell>
    );
  }

  const draftRes = await fetchBackendSsr<{
    csrfToken: string;
    unreadNotificationsCount: number;
    draft: {
      draftId: string;
      step: number;
      data: Record<string, unknown>;
      updatedAt: number;
    } | null;
  }>("/api/internal/ssr/account/draft");

  return (
    <MemberShell
      csrfToken={draftRes.csrfToken}
      unreadNotifications={draftRes.unreadNotificationsCount}
      requiresStage1
    >
      <Stage1IntakeWizard
        csrfToken={draftRes.csrfToken}
        lookups={lookupsRes.lookups}
        initialDraft={draftRes.draft}
        needsPhone={Boolean(overviewRes.dashboard.needsPhone)}
      />
    </MemberShell>
  );
}
