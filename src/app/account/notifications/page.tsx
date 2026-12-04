import { redirect } from "next/navigation";
import { MemberNotificationsClient } from "@/components/MemberNotificationsClient";
import { MemberShell } from "@/components/MemberShell";
import { getSsrMemberSession } from "@/server/auth/ssr";
import { getMemberDashboard, listMemberNotifications } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function MemberNotificationsPage() {
  const session = await getSsrMemberSession();
  if (!session) {
    redirect("/login?next=/account/notifications");
  }

  const [dashboard, items] = [
    getMemberDashboard(session.principal),
    listMemberNotifications(session.principal),
  ];

  return (
    <MemberShell
      csrfToken={session.csrfToken}
      unreadNotifications={dashboard.unreadNotificationsCount}
    >
      <MemberNotificationsClient csrfToken={session.csrfToken} initialItems={items} />
    </MemberShell>
  );
}
