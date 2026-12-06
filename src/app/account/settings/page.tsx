import { redirect } from "next/navigation";
import { MemberSettingsClient } from "@/components/MemberSettingsClient";
import { MemberShell } from "@/components/MemberShell";
import { getSsrMemberSession } from "@/server/auth/ssr";
import { getMemberDashboard, getOwnAccountSummary } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function MemberSettingsPage() {
  const session = await getSsrMemberSession();
  if (!session) {
    redirect("/login?next=/account/settings");
  }

  const [dashboard, summary] = [
    getMemberDashboard(session.principal),
    getOwnAccountSummary(session.principal),
  ];

  return (
    <MemberShell
      csrfToken={session.csrfToken}
      unreadNotifications={dashboard.unreadNotificationsCount}
    >
      <MemberSettingsClient
        csrfToken={session.csrfToken}
        initialSummary={{
          fullName: summary.fullName,
          email: summary.email,
          phoneMasked: summary.phoneMasked,
          preferredLanguage: summary.preferredLanguage,
        }}
      />
    </MemberShell>
  );
}
