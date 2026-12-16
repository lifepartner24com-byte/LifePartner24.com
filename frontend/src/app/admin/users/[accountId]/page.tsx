import { AdminShell } from "@/components/AdminShell";
import { AdminUserDetailClient, type AdminUserWorkspaceData } from "@/components/AdminUserDetailClient";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";

export const dynamic = "force-dynamic";

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ accountId: string }>;
}) {
  const { accountId } = await params;
  const loaded = await loadAdminSsrPage<AdminUserWorkspaceData>(
    `/api/internal/ssr/admin/users/${encodeURIComponent(accountId)}`,
  );

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminUserDetailClient csrfToken={loaded.shell.csrfToken} initialData={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
