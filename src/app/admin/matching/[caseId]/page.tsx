import { redirect } from "next/navigation";
import { AdminMatchingClient } from "@/components/AdminMatchingClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { findAndRankMatches } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AdminMatchingPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const admin = await getSsrStaffSession();
  if (!admin) redirect("/admin/login");
  const { caseId } = await params;

  const loaded = runSsrLoader(() => findAndRankMatches(admin.principal, caseId));

  return (
    <AdminShell
      csrfToken={admin.csrfToken}
      adminName={admin.principal.displayName}
      adminEmail={ADMIN_EMAIL}
    >
      {loaded.ok ? (
        <AdminMatchingClient
          csrfToken={admin.csrfToken}
          caseId={caseId}
          initialCandidates={loaded.data}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
