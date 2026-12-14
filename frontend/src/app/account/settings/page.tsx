import { redirect } from "next/navigation";
import { MemberSettingsClient } from "@/components/MemberSettingsClient";
import { MemberShell } from "@/components/MemberShell";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";

export const dynamic = "force-dynamic";

export default async function MemberSettingsPage() {
  let payload: {
    csrfToken: string;
    unreadNotificationsCount: number;
    hasStage1Profile?: boolean;
    summary: {
      fullName: string;
      email: string | null;
      phoneMasked: string;
      preferredLanguage: string;
      hasPassword?: boolean;
    };
  };
  try {
    payload = await fetchBackendSsr("/api/internal/ssr/account/settings");
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account/settings");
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
      <MemberSettingsClient
        csrfToken={payload.csrfToken}
        initialSummary={{
          fullName: payload.summary.fullName,
          email: payload.summary.email,
          phoneMasked: payload.summary.phoneMasked,
          preferredLanguage: payload.summary.preferredLanguage,
          hasPassword: payload.summary.hasPassword ?? true,
        }}
      />
    </MemberShell>
  );
}
