import { redirect } from "next/navigation";
import { MemberShell } from "@/components/MemberShell";
import {
  MemberSuggestionsClient,
  type SuggestionCardItem,
} from "@/components/MemberSuggestionsClient";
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
  };
  let payload: SuggestionsPayload;
  let lookupsRes: { lookups: Record<string, PublicLookupItem[]> };
  try {
    [payload, lookupsRes] = await Promise.all([
      fetchBackendSsr<SuggestionsPayload>(`/api/internal/ssr/account/suggestions${qs}`),
      fetchBackendSsr<{ lookups: Record<string, PublicLookupItem[]> }>("/api/lookups"),
    ]);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account/suggestions");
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
        lookups={lookupsRes.lookups}
      />
    </MemberShell>
  );
}
