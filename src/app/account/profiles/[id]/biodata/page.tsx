import { redirect } from "next/navigation";
import { MemberShell } from "@/components/MemberShell";
import { Stage2BiodataClient } from "@/components/Stage2BiodataClient";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrMemberSession } from "@/server/auth/ssr";
import {
  getMemberDashboard,
  getMemberProfileDetail,
  getPublicLookups,
} from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function Stage2BiodataPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSsrMemberSession();
  if (!session) redirect("/login");
  const { id } = await params;

  const dashboard = getMemberDashboard(session.principal);
  const loaded = runSsrLoader(() => getMemberProfileDetail(session.principal, id));
  const lookups = getPublicLookups(session.principal);

  return (
    <MemberShell
      csrfToken={session.csrfToken}
      unreadNotifications={dashboard.unreadNotificationsCount}
    >
      {loaded.ok ? (
        <Stage2BiodataClient
          csrfToken={session.csrfToken}
          detail={loaded.data}
          lookups={lookups}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} backHref="/account" />
      )}
    </MemberShell>
  );
}
