import { redirect } from "next/navigation";
import { MemberSessionsClient } from "@/components/MemberSessionsClient";
import { MemberShell } from "@/components/MemberShell";
import { getSsrMemberSession } from "@/server/auth/ssr";
import { getMemberDashboard, listOwnSessions } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function MemberSessionsPage() {
  const session = await getSsrMemberSession();
  if (!session) {
    redirect("/login?next=/account/sessions");
  }

  const [dashboard, sessions] = [
    getMemberDashboard(session.principal),
    listOwnSessions(session.principal),
  ];

  return (
    <MemberShell
      csrfToken={session.csrfToken}
      unreadNotifications={dashboard.unreadNotificationsCount}
    >
      <MemberSessionsClient csrfToken={session.csrfToken} initialSessions={sessions} />
    </MemberShell>
  );
}
