import { AdminReportsClient } from "@/components/AdminReportsClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { AdminDashboardMetrics, AdminOverview } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const loaded = await loadAdminSsrPage<{
    overview: AdminOverview;
    metrics: AdminDashboardMetrics;
    auditLogs: Array<{
      id: number;
      at: number;
      actorType: string;
      action: string;
      entityType: string;
      entityId: string;
      outcome: string;
      afterHours: number;
    }>;
  }>("/api/internal/ssr/admin/reports");

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminReportsClient
          csrfToken={loaded.shell.csrfToken}
          initialOverview={loaded.data.overview}
          initialMetrics={loaded.data.metrics}
          initialAuditLogs={loaded.data.auditLogs}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
