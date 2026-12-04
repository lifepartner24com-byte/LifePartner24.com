import { redirect } from "next/navigation";
import { MemberShell } from "@/components/MemberShell";
import {
  MemberSuggestionsClient,
  type SuggestionCardItem,
} from "@/components/MemberSuggestionsClient";
import { getSsrMemberSession } from "@/server/auth/ssr";
import { getMemberDashboard, listMemberSuggestions } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function MemberSuggestionsPage({
  searchParams,
}: {
  searchParams: Promise<{ caseId?: string }>;
}) {
  const session = await getSsrMemberSession();
  if (!session) {
    redirect("/login?next=/account/suggestions");
  }
  const query = await searchParams;
  const dashboard = getMemberDashboard(session.principal);
  const casesWithOpen = dashboard.profiles
    .filter((p) => p.caseId && p.caseState !== "Closed")
    .map((p) => ({
      caseId: p.caseId!,
      refCode: p.refCode ?? "—",
      subjectName: p.subjectName,
    }));

  const selectedCaseId =
    query.caseId && casesWithOpen.some((c) => c.caseId === query.caseId)
      ? query.caseId
      : (casesWithOpen[0]?.caseId ?? null);

  let initialItems: SuggestionCardItem[] = [];
  if (selectedCaseId) {
    initialItems = listMemberSuggestions(session.principal, selectedCaseId);
  }

  return (
    <MemberShell
      csrfToken={session.csrfToken}
      unreadNotifications={dashboard.unreadNotificationsCount}
    >
      <MemberSuggestionsClient
        csrfToken={session.csrfToken}
        casesWithOpen={casesWithOpen}
        selectedCaseId={selectedCaseId}
        initialItems={initialItems}
      />
    </MemberShell>
  );
}
