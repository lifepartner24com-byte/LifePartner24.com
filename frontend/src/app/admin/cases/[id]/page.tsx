import { AdminCaseClient } from "@/components/AdminCaseClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { StaffCaseWorkspace } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminCaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const loaded = await loadAdminSsrPage<StaffCaseWorkspace>(
    `/api/internal/ssr/admin/cases/${encodeURIComponent(id)}`,
  );

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminCaseClient csrfToken={loaded.shell.csrfToken} initialWorkspace={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
