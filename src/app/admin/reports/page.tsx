import { redirect } from "next/navigation";
import { AdminReportsClient } from "@/components/AdminReportsClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { ADMIN_EMAIL } from "@/server/config/admin";
import {
  adminListAuditLogs,
  getAdminDashboardMetrics,
  getAdminOverview,
} from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AdminReportsPage() {
  const admin = await getSsrStaffSession();
  if (!admin) redirect("/admin/login");

  const loaded = runSsrLoader(() => ({
    overview: getAdminOverview(admin.principal),
    metrics: getAdminDashboardMetrics(admin.principal),
    auditLogs: adminListAuditLogs(admin.principal),
  }));

  return (
    <AdminShell
      csrfToken={admin.csrfToken}
      adminName={admin.principal.displayName}
      adminEmail={ADMIN_EMAIL}
    >
      {loaded.ok ? (
        <AdminReportsClient
          csrfToken={admin.csrfToken}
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
