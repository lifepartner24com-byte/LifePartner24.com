import { redirect } from "next/navigation";
import { MemberShell } from "@/components/MemberShell";
import { Stage2BiodataClient } from "@/components/Stage2BiodataClient";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { fetchBackendSsr, UnauthorizedError } from "@/lib/backendClient";
import type { MemberProfileDetail, PublicLookupItem } from "@/lib/contracts";
import { runSsrLoaderAsync } from "@/lib/ssrGuard";

export const dynamic = "force-dynamic";

export default async function Stage2BiodataPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  let lookupsRes: { lookups: Record<string, PublicLookupItem[]> };
  let overviewRes: {
    csrfToken: string;
    dashboard: { unreadNotificationsCount: number };
  };
  try {
    [overviewRes, lookupsRes] = await Promise.all([
      fetchBackendSsr<{
        csrfToken: string;
        dashboard: { unreadNotificationsCount: number };
      }>("/api/internal/ssr/account/overview"),
      fetchBackendSsr<{ lookups: Record<string, PublicLookupItem[]> }>("/api/lookups"),
    ]);
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/login");
    }
    throw err;
  }

  const loaded = await runSsrLoaderAsync(async () => {
    const res = await fetchBackendSsr<{ detail: MemberProfileDetail }>(
      `/api/internal/ssr/account/profiles/${encodeURIComponent(id)}/biodata`,
    );
    return res.detail;
  });

  return (
    <MemberShell
      csrfToken={overviewRes.csrfToken}
      unreadNotifications={overviewRes.dashboard.unreadNotificationsCount}
    >
      {loaded.ok ? (
        <Stage2BiodataClient
          csrfToken={overviewRes.csrfToken}
          detail={loaded.data}
          lookups={lookupsRes.lookups}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} backHref="/account" />
      )}
    </MemberShell>
  );
}
