import { redirect } from "next/navigation";
import { AdminCaseClient } from "@/components/AdminCaseClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { getStaffCaseWorkspace } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AdminCaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const admin = await getSsrStaffSession();
  if (!admin) redirect("/admin/login");
  const { id } = await params;

  const loaded = runSsrLoader(() => getStaffCaseWorkspace(admin.principal, id));

  return (
    <AdminShell
      csrfToken={admin.csrfToken}
      adminName={admin.principal.displayName}
      adminEmail={ADMIN_EMAIL}
    >
      {loaded.ok ? (
        <AdminCaseClient csrfToken={admin.csrfToken} initialWorkspace={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
