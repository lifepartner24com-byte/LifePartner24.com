import { redirect } from "next/navigation";
import { MemberShell } from "@/components/MemberShell";
import {
  MemberSuggestionsClient,
  type SuggestionCardItem,
} from "@/components/MemberSuggestionsClient";
import { EmptyStateCard } from "@/components/UiPrimitives";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";
import type { FindMatchesPayload, MemberDashboardSummary, PublicLookupItem } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function MemberSuggestionsPage({
  searchParams,
}: {
  searchParams: Promise<{ caseId?: string }>;
}) {
  const query = await searchParams;
  const qs = query.caseId ? `?caseId=${encodeURIComponent(query.caseId)}` : "";

  type SuggestionsPayload = {
    csrfToken: string;
    dashboard: MemberDashboardSummary;
    activeCaseId: string | null;
    suggestions: SuggestionCardItem[];
    findMatches: FindMatchesPayload;
    lookups: Record<string, PublicLookupItem[]>;
  };
  let payload: SuggestionsPayload;
  try {
    payload = await fetchBackendSsr<SuggestionsPayload>(
      `/api/internal/ssr/account/suggestions${qs}`,
    );
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account/suggestions");
    }
    throw err;
  }

  const isMatchConfirmed = payload.dashboard.profiles.some(
    (p) => p.caseState === "Closed" && p.closedOutcome === "Matched",
  );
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

  if (isMatchConfirmed) {
    return (
      <MemberShell
        csrfToken={payload.csrfToken}
        unreadNotifications={payload.dashboard.unreadNotificationsCount}
        requiresStage1
      >
        <div className="mx-auto max-w-2xl py-8">
          <EmptyStateCard
            title="Match Confirmed — Find Matches Closed"
            description="Congratulations! Your match has been confirmed by our team. Your profile is now private and Find Matches is locked. You can still view your Overview, Biodata, Notices, and Settings anytime."
            actionHref="/account"
            actionLabel="Back to Overview"
          />
        </div>
      </MemberShell>
    );
  }

  if (!isVerified) {
    return (
      <MemberShell
        csrfToken={payload.csrfToken}
        unreadNotifications={payload.dashboard.unreadNotificationsCount}
        requiresStage1
      >
        <div className="mx-auto max-w-2xl py-8">
          <EmptyStateCard
            title="Find Matches Locked Until Admin Approval"
            description="Complete and submit your Biodata so our team can verify and approve your profile. Once approved, Find Matches will unlock automatically."
            actionHref="/account/profiles/new"
            actionLabel="Go to Biodata"
          />
        </div>
      </MemberShell>
    );
  }

  const casesWithOpen = payload.dashboard.profiles
    .filter((p) => p.caseId && p.caseState !== "Closed")
    .map((p) => ({
      caseId: p.caseId!,
      refCode: p.refCode ?? "—",
      subjectName: p.subjectName,
    }));

  return (
    <MemberShell
      csrfToken={payload.csrfToken}
      unreadNotifications={payload.dashboard.unreadNotificationsCount}
    >
      <MemberSuggestionsClient
        csrfToken={payload.csrfToken}
        casesWithOpen={casesWithOpen}
        selectedCaseId={payload.activeCaseId}
        initialItems={payload.suggestions}
        findMatches={payload.findMatches}
        lookups={payload.lookups}
      />
    </MemberShell>
  );
}
