import { redirect } from "next/navigation";
import { MemberNotificationsClient } from "@/components/MemberNotificationsClient";
import { MemberShell } from "@/components/MemberShell";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";

export const dynamic = "force-dynamic";

export default async function MemberNotificationsPage() {
  let payload: {
    csrfToken: string;
    unreadNotificationsCount: number;
    hasStage1Profile?: boolean;
    notifications: Array<{
      id: string;
      templateKey: string;
      vars: string;
      status: string;
      createdAt: number;
      readAt: number | null;
    }>;
  };
  try {
    payload = await fetchBackendSsr("/api/internal/ssr/account/notifications");
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account/notifications");
    }
    throw err;
  }

  const requiresStage1 = payload.hasStage1Profile === false;

  return (
    <MemberShell
      csrfToken={payload.csrfToken}
      unreadNotifications={payload.unreadNotificationsCount}
      requiresStage1={requiresStage1}
    >
      <MemberNotificationsClient
        csrfToken={payload.csrfToken}
        initialItems={payload.notifications}
        requiresStage1={requiresStage1}
      />
    </MemberShell>
  );
}
