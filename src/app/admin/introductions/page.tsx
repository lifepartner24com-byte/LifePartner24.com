import { redirect } from "next/navigation";
import { AdminIntroductionsClient } from "@/components/AdminIntroductionsClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { listStaffIntroductionsQueue } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AdminIntroductionsPage() {
  const admin = await getSsrStaffSession();
  if (!admin) redirect("/admin/login");

  const loaded = runSsrLoader(() => listStaffIntroductionsQueue(admin.principal));

  return (
    <AdminShell
      csrfToken={admin.csrfToken}
      adminName={admin.principal.displayName}
      adminEmail={ADMIN_EMAIL}
    >
      {loaded.ok ? (
        <AdminIntroductionsClient csrfToken={admin.csrfToken} initialItems={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
