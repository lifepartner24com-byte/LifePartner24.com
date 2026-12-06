import { AdminShell } from "@/components/AdminShell";
import { AdminUsersClient } from "@/components/AdminUsersClient";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { AdminUserProfileItem } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ approval?: string }>;
}) {
  const resolvedSearch = await searchParams;
  const approvalFilter = (
    ["all", "pending", "approved", "rejected", "no_profile"].includes(
      resolvedSearch.approval ?? "",
    )
      ? resolvedSearch.approval
      : "all"
  ) as "all" | "pending" | "approved" | "rejected" | "no_profile";

  const loaded = await loadAdminSsrPage<{
    items: AdminUserProfileItem[];
    total: number;
    page: number;
    pageSize: number;
  }>(`/api/internal/ssr/admin/users?approval=${encodeURIComponent(approvalFilter)}`);

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminUsersClient
          csrfToken={loaded.shell.csrfToken}
          initialData={loaded.data}
          initialApprovalFilter={approvalFilter}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
