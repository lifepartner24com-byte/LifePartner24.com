import { redirect } from "next/navigation";
import { DeskMeetingsClient } from "@/components/DeskMeetingsClient";
import { DeskShell } from "@/components/DeskShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { listStaffMeetingsQueue } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskMeetingsPage() {
  const staff = await getSsrStaffSession();
  if (!staff) redirect("/desk/login");
  const loaded = runSsrLoader(() => listStaffMeetingsQueue(staff.principal));

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      {loaded.ok ? (
        <DeskMeetingsClient csrfToken={staff.csrfToken} initialItems={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </DeskShell>
  );
}
