import { redirect } from "next/navigation";
import { DeskIntroductionsClient } from "@/components/DeskIntroductionsClient";
import { DeskShell } from "@/components/DeskShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { listStaffIntroductionsQueue } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskIntroductionsPage() {
  const staff = await getSsrStaffSession();
  if (!staff) redirect("/desk/login");
  const loaded = runSsrLoader(() => listStaffIntroductionsQueue(staff.principal));

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      {loaded.ok ? (
        <DeskIntroductionsClient csrfToken={staff.csrfToken} initialItems={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </DeskShell>
  );
}
