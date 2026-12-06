import { redirect } from "next/navigation";
import { AdminShell } from "@/components/AdminShell";
import { AdminUsersClient } from "@/components/AdminUsersClient";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { listAdminUsersAndProfiles } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ approval?: string }>;
}) {
  const admin = await getSsrStaffSession();
  if (!admin) redirect("/admin/login");

  const resolvedSearch = await searchParams;
  const approvalFilter = (
    ["all", "pending", "approved", "rejected", "no_profile"].includes(
      resolvedSearch.approval ?? "",
    )
      ? resolvedSearch.approval
      : "all"
  ) as "all" | "pending" | "approved" | "rejected" | "no_profile";

  const loaded = runSsrLoader(() =>
    listAdminUsersAndProfiles(admin.principal, { approvalFilter, page: 1, pageSize: 15 }),
  );

  return (
    <AdminShell
      csrfToken={admin.csrfToken}
      adminName={admin.principal.displayName}
      adminEmail={ADMIN_EMAIL}
    >
      {loaded.ok ? (
        <AdminUsersClient
          csrfToken={admin.csrfToken}
          initialData={loaded.data}
          initialApprovalFilter={approvalFilter}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
