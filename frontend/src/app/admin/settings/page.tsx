import { AdminSettingsClient } from "@/components/AdminSettingsClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { AdminOverview } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const loaded = await loadAdminSsrPage<AdminOverview>("/api/internal/ssr/admin/settings");

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminSettingsClient csrfToken={loaded.shell.csrfToken} initialData={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
