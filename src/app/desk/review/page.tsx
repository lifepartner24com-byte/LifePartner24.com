import { redirect } from "next/navigation";
import { DeskReviewClient } from "@/components/DeskReviewClient";
import { DeskShell } from "@/components/DeskShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { listModerationAndFlagsQueue } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskReviewPage() {
  const staff = await getSsrStaffSession();
  if (!staff) redirect("/desk/login");
  const loaded = runSsrLoader(() => listModerationAndFlagsQueue(staff.principal));

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      {loaded.ok ? (
        <DeskReviewClient csrfToken={staff.csrfToken} initialData={loaded.data} />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </DeskShell>
  );
}
