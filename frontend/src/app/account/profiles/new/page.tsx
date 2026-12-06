import { redirect } from "next/navigation";
import { MemberShell } from "@/components/MemberShell";
import { Stage1IntakeWizard } from "@/components/Stage1IntakeWizard";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";
import type { PublicLookupItem } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function NewProfileIntakePage() {
  let draftRes: {
    csrfToken: string;
    unreadNotificationsCount: number;
    draft: { draftId: string; step: number; data: Record<string, unknown>; updatedAt: number } | null;
  };
  let lookupsRes: { lookups: Record<string, PublicLookupItem[]> };
  try {
    [draftRes, lookupsRes] = await Promise.all([
      fetchBackendSsr<{
        csrfToken: string;
        unreadNotificationsCount: number;
        draft: {
          draftId: string;
          step: number;
          data: Record<string, unknown>;
          updatedAt: number;
        } | null;
      }>("/api/internal/ssr/account/draft"),
      fetchBackendSsr<{ lookups: Record<string, PublicLookupItem[]> }>("/api/lookups"),
    ]);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login?next=/account/profiles/new");
    }
    throw err;
  }

  return (
    <MemberShell
      csrfToken={draftRes.csrfToken}
      unreadNotifications={draftRes.unreadNotificationsCount}
    >
      <Stage1IntakeWizard
        csrfToken={draftRes.csrfToken}
        lookups={lookupsRes.lookups}
        initialDraft={draftRes.draft}
      />
    </MemberShell>
  );
}
