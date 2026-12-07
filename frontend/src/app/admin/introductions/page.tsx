import { AdminIntroductionsClient } from "@/components/AdminIntroductionsClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { AdminMatchRequestRow, StaffIntroductionItem } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminIntroductionsPage() {
  const loaded = await loadAdminSsrPage<{
    introductions: StaffIntroductionItem[];
    matchRequests: AdminMatchRequestRow[];
  }>("/api/internal/ssr/admin/introductions");

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminIntroductionsClient
          csrfToken={loaded.shell.csrfToken}
          initialItems={loaded.data.introductions}
          initialMatchRequests={loaded.data.matchRequests}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
