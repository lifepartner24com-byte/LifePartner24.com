import { redirect } from "next/navigation";
import { AdminQueueClient } from "@/components/AdminQueueClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { getStaffQueueOverview } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AdminQueuePage() {
  const admin = await getSsrStaffSession();
  if (!admin) redirect("/admin/login");

  const loaded = runSsrLoader(() => getStaffQueueOverview(admin.principal, { tab: "new" }));

  return (
    <AdminShell
      csrfToken={admin.csrfToken}
      adminName={admin.principal.displayName}
      adminEmail={ADMIN_EMAIL}
    >
      {loaded.ok ? (
        <AdminQueueClient csrfToken={admin.csrfToken} initialData={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
