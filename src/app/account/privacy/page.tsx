import { redirect } from "next/navigation";
import { MemberPrivacyClient } from "@/components/MemberPrivacyClient";
import { MemberShell } from "@/components/MemberShell";
import { getSsrMemberSession } from "@/server/auth/ssr";
import { getMemberDashboard, listMemberPrivacyRequests } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function MemberPrivacyPage() {
  const session = await getSsrMemberSession();
  if (!session) {
    redirect("/login?next=/account/privacy");
  }

  const [dashboard, requests] = [
    getMemberDashboard(session.principal),
    listMemberPrivacyRequests(session.principal),
  ];

  return (
    <MemberShell
      csrfToken={session.csrfToken}
      unreadNotifications={dashboard.unreadNotificationsCount}
    >
      <MemberPrivacyClient
        csrfToken={session.csrfToken}
        profiles={dashboard.profiles.map((p) => ({
          profileId: p.profileId,
          subjectName: p.subjectName,
        }))}
        initialRequests={requests}
      />
    </MemberShell>
  );
}
