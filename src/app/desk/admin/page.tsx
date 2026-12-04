import { redirect } from "next/navigation";
import { DeskAdminClient } from "@/components/DeskAdminClient";
import { DeskShell } from "@/components/DeskShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { getAdminOverview } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskAdminPage() {
  const staff = await getSsrStaffSession();
  if (!staff) redirect("/desk/login");
  const loaded = runSsrLoader(() => getAdminOverview(staff.principal));

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      {loaded.ok ? (
        <DeskAdminClient
          csrfToken={staff.csrfToken}
          currentStaffId={staff.principal.staffId}
          initialData={loaded.data}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </DeskShell>
  );
}
