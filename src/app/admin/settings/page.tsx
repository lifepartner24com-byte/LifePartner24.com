import { redirect } from "next/navigation";
import { AdminSettingsClient } from "@/components/AdminSettingsClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { getAdminOverview } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const admin = await getSsrStaffSession();
  if (!admin) redirect("/admin/login");

  const loaded = runSsrLoader(() => getAdminOverview(admin.principal));

  return (
    <AdminShell
      csrfToken={admin.csrfToken}
      adminName={admin.principal.displayName}
      adminEmail={ADMIN_EMAIL}
    >
      {loaded.ok ? (
        <AdminSettingsClient csrfToken={admin.csrfToken} initialData={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
