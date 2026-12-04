import { redirect } from "next/navigation";
import { DeskQueueClient } from "@/components/DeskQueueClient";
import { DeskShell } from "@/components/DeskShell";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { getStaffQueueOverview, resolveStaffScope, type StaffQueueTab } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskQueuePage() {
  const staff = await getSsrStaffSession();
  if (!staff) {
    redirect("/desk/login");
  }

  const defaultTab: StaffQueueTab =
    resolveStaffScope(staff.principal, "P01") !== "none"
      ? "new"
      : resolveStaffScope(staff.principal, "P24") !== "none"
        ? "stage2_review"
        : "my_cases";

  const initialData = getStaffQueueOverview(staff.principal, { tab: defaultTab });

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      <DeskQueueClient csrfToken={staff.csrfToken} initialData={initialData} />
    </DeskShell>
  );
}
