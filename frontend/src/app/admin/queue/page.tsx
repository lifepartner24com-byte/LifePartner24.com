import { AdminQueueClient } from "@/components/AdminQueueClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { StaffQueueOverview } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminQueuePage() {
  const loaded = await loadAdminSsrPage<StaffQueueOverview>(
    "/api/internal/ssr/admin/queue?tab=active",
  );

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminQueueClient csrfToken={loaded.shell.csrfToken} initialData={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
