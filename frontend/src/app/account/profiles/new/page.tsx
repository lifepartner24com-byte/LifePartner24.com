import { redirect } from "next/navigation";
import { MemberShell } from "@/components/MemberShell";
import { Stage1IntakeWizard } from "@/components/Stage1IntakeWizard";
import { Stage2BiodataClient } from "@/components/Stage2BiodataClient";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";
import type {
  MemberDashboardSummary,
  MemberProfileDetail,
  PublicLookupItem,
} from "@/lib/contracts";

export const dynamic = "force-dynamic";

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
    const caseState = detailRes.detail.caseInfo?.state ?? existingProfile.caseState ?? "";
    const isVerified = [
      "Active",
      "MatchSuggested",
      "MemberInterested",
      "CounterpartyFlagged",
      "BothConsented",
      "MeetingScheduled",
    ].includes(caseState);

    return (
      <MemberShell
        csrfToken={overviewRes.csrfToken}
        unreadNotifications={overviewRes.dashboard.unreadNotificationsCount}
        requiresStage1={!isVerified}
      >
        <Stage2BiodataClient
          csrfToken={overviewRes.csrfToken}
          detail={detailRes.detail}
          lookups={lookupsRes.lookups}
        />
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
