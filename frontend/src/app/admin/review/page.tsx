import { AdminReviewClient } from "@/components/AdminReviewClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";
import type { ModerationReviewData } from "@/lib/contracts";

export const dynamic = "force-dynamic";

export default async function AdminReviewPage() {
  const loaded = await loadAdminSsrPage<ModerationReviewData>("/api/internal/ssr/admin/review");

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminReviewClient csrfToken={loaded.shell.csrfToken} initialData={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
