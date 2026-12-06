import { redirect } from "next/navigation";
import { MemberDashboardClient } from "@/components/MemberDashboardClient";
import { MemberShell } from "@/components/MemberShell";
import { getSsrMemberSession } from "@/server/auth/ssr";
import { getMemberDashboard, getOwnAccountSummary } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function MemberDashboardPage() {
  const session = await getSsrMemberSession();
  if (!session) {
    redirect("/login?next=/account");
  }

  const dashboard = getMemberDashboard(session.principal);
  const summary = getOwnAccountSummary(session.principal);

  return (
    <MemberShell
      csrfToken={session.csrfToken}
      unreadNotifications={dashboard.unreadNotificationsCount}
    >
      <MemberDashboardClient
        csrfToken={session.csrfToken}
        initialDashboard={dashboard}
        fullName={summary.fullName}
        email={summary.email}
        accountPhoneLast4={summary.phoneLast4}
      />
    </MemberShell>
  );
}
