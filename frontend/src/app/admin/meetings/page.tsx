import { AdminMeetingsClient } from "@/components/AdminMeetingsClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { StaffMeetingItem } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminMeetingsPage() {
  const loaded = await loadAdminSsrPage<StaffMeetingItem[]>("/api/internal/ssr/admin/meetings");

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminMeetingsClient csrfToken={loaded.shell.csrfToken} initialItems={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
