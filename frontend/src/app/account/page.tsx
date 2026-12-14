import { redirect } from "next/navigation";
import { MemberDashboardClient } from "@/components/MemberDashboardClient";
import { MemberShell } from "@/components/MemberShell";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";
import type { MemberDashboardSummary } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function MemberDashboardPage() {
  let payload: {
    csrfToken: string;
    dashboard: MemberDashboardSummary;
    summary: { fullName: string; email: string | null; phoneLast4: string; phoneE164?: string };
  };
  try {
    payload = await fetchBackendSsr("/api/internal/ssr/account/overview");
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account");
    }
    throw err;
  }

  if (payload.dashboard.profiles.length === 0) {
    redirect("/account/profiles/new");
  }

  return (
    <MemberShell
      csrfToken={payload.csrfToken}
      unreadNotifications={payload.dashboard.unreadNotificationsCount}
    >
      <MemberDashboardClient
        csrfToken={payload.csrfToken}
        initialDashboard={payload.dashboard}
        fullName={payload.summary.fullName}
        email={payload.summary.email}
        accountPhoneLast4={payload.summary.phoneLast4}
        accountPhoneE164={payload.summary.phoneE164}
      />
    </MemberShell>
  );
}
