import { AdminLedgerClient } from "@/components/AdminLedgerClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { StaffLedgerData } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminLedgerPage() {
  const loaded = await loadAdminSsrPage<StaffLedgerData>("/api/internal/ssr/admin/ledger");

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminLedgerClient csrfToken={loaded.shell.csrfToken} initialData={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
