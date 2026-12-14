import { redirect } from "next/navigation";
import { MemberSessionsClient } from "@/components/MemberSessionsClient";
import { MemberShell } from "@/components/MemberShell";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";

export const dynamic = "force-dynamic";

export default async function MemberSessionsPage() {
  let payload: {
    csrfToken: string;
    unreadNotificationsCount: number;
    hasStage1Profile?: boolean;
    sessions: Array<{
      id: string;
      uaSummary: string;
      createdAt: number;
      lastSeenAt: number;
      isCurrent: boolean;
    }>;
  };
  try {
    payload = await fetchBackendSsr("/api/internal/ssr/account/sessions");
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account/sessions");
    }
    throw err;
  }

  if (payload.hasStage1Profile === false) {
    redirect("/account/profiles/new");
  }

  return (
    <MemberShell
      csrfToken={payload.csrfToken}
      unreadNotifications={payload.unreadNotificationsCount}
    >
      <MemberSessionsClient
        csrfToken={payload.csrfToken}
        initialSessions={payload.sessions}
      />
    </MemberShell>
  );
}
