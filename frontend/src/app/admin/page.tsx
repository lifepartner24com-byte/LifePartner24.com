import { AdminOverviewClient } from "@/components/AdminOverviewClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { AdminDashboardMetrics } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminHomePage() {
  const loaded = await loadAdminSsrPage<AdminDashboardMetrics>("/api/internal/ssr/admin/overview");

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminOverviewClient metrics={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
