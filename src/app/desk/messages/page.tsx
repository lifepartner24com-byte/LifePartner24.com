import { redirect } from "next/navigation";
import { DeskLeadsClient } from "@/components/DeskLeadsClient";
import { DeskShell } from "@/components/DeskShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { listStaffContactMessages } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskMessagesPage() {
  const staff = await getSsrStaffSession();
  if (!staff) redirect("/desk/login");
  const loaded = runSsrLoader(() => listStaffContactMessages(staff.principal));

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      {loaded.ok ? (
        <DeskLeadsClient
          csrfToken={staff.csrfToken}
          title="Contact Us Messages"
          endpoint="/api/desk/messages"
          idFieldName="messageId"
          listPropName="messages"
          initialItems={loaded.data.map((r) => ({
            id: r.id,
            name: r.name,
            phone: r.phone,
            email: r.email,
            subjectLabel: r.topic,
            message: r.message,
            status: r.status,
            notes: r.notes,
            createdAt: r.createdAt,
          }))}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </DeskShell>
  );
}
