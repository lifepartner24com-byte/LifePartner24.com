import { redirect } from "next/navigation";
import { MemberShell } from "@/components/MemberShell";
import { Stage1IntakeWizard } from "@/components/Stage1IntakeWizard";
import { getSsrMemberSession } from "@/server/auth/ssr";
import {
  getLatestIntakeDraft,
  getMemberDashboard,
  getPublicLookups,
} from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function NewProfileIntakePage() {
  const session = await getSsrMemberSession();
  if (!session) {
    redirect("/login?next=/account/profiles/new");
  }

  const [lookups, initialDraft, dashboard] = [
    getPublicLookups(session.principal),
    getLatestIntakeDraft(session.principal),
    getMemberDashboard(session.principal),
  ];

  return (
    <MemberShell
      csrfToken={session.csrfToken}
      unreadNotifications={dashboard.unreadNotificationsCount}
    >
      <Stage1IntakeWizard
        csrfToken={session.csrfToken}
        lookups={lookups}
        initialDraft={initialDraft}
      />
    </MemberShell>
  );
}
