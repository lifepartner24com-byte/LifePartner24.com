import { redirect } from "next/navigation";
import { DeskCaseClient } from "@/components/DeskCaseClient";
import { DeskShell } from "@/components/DeskShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { getStaffCaseWorkspace } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskCaseDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const staff = await getSsrStaffSession();
  if (!staff) redirect("/desk/login");
  const { id } = await params;
  const loaded = runSsrLoader(() => getStaffCaseWorkspace(staff.principal, id));

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      {loaded.ok ? (
        <DeskCaseClient csrfToken={staff.csrfToken} initialWorkspace={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </DeskShell>
  );
}
