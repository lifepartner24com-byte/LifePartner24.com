import { redirect } from "next/navigation";
import { MemberPrivacyClient } from "@/components/MemberPrivacyClient";
import { MemberShell } from "@/components/MemberShell";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";
import type { MemberDashboardSummary } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function MemberPrivacyPage() {
  let payload: {
    csrfToken: string;
    dashboard: MemberDashboardSummary;
    requests: Array<{
      id: string;
      profileId: string | null;
      kind: string;
      status: string;
      legalHoldReason: string | null;
      requestedAt: number;
      completedAt: number | null;
      exportId: string | null;
      exportExpiresAt: number | null;
    }>;
  };
  try {
    payload = await fetchBackendSsr("/api/internal/ssr/account/privacy");
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account/privacy");
    }
    throw err;
  }

  const isVerified = payload.dashboard.profiles.some((p) =>
    [
      "Active",
      "MatchSuggested",
      "MemberInterested",
      "CounterpartyFlagged",
      "BothConsented",
      "MeetingScheduled",
    ].includes(p.caseState ?? ""),
  );
  if (!isVerified) {
    redirect("/account/profiles/new");
  }

  return (
    <MemberShell
      csrfToken={payload.csrfToken}
      unreadNotifications={payload.dashboard.unreadNotificationsCount}
    >
      <MemberPrivacyClient
        csrfToken={payload.csrfToken}
        profiles={payload.dashboard.profiles.map((p) => ({
          profileId: p.profileId,
          subjectName: p.subjectName,
        }))}
        initialRequests={payload.requests}
      />
    </MemberShell>
  );
}
