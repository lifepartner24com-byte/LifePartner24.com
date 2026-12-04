import { redirect } from "next/navigation";
import { DeskMatchingClient } from "@/components/DeskMatchingClient";
import { DeskShell } from "@/components/DeskShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { findAndRankMatches } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskMatchingPage({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const staff = await getSsrStaffSession();
  if (!staff) redirect("/desk/login");
  const { caseId } = await params;
  const loaded = runSsrLoader(() => findAndRankMatches(staff.principal, caseId));

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      {loaded.ok ? (
        <DeskMatchingClient
          csrfToken={staff.csrfToken}
          caseId={caseId}
          initialCandidates={loaded.data}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </DeskShell>
  );
}
