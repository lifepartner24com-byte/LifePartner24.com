import { AdminMatchingClient } from "@/components/AdminMatchingClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { RankedCandidate } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminMatchingPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const { caseId } = await params;
  const loaded = await loadAdminSsrPage<RankedCandidate[]>(
    `/api/internal/ssr/admin/matching/${encodeURIComponent(caseId)}`,
  );

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminMatchingClient
          csrfToken={loaded.shell.csrfToken}
          caseId={caseId}
          initialCandidates={loaded.data}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
