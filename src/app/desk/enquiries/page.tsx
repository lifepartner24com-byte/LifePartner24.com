import { redirect } from "next/navigation";
import { DeskLeadsClient } from "@/components/DeskLeadsClient";
import { DeskShell } from "@/components/DeskShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { listStaffEnquiries } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function DeskEnquiriesPage() {
  const staff = await getSsrStaffSession();
  if (!staff) redirect("/desk/login");
  const loaded = runSsrLoader(() => listStaffEnquiries(staff.principal));

  return (
    <DeskShell
      csrfToken={staff.csrfToken}
      displayName={staff.principal.displayName}
      roles={staff.principal.roles}
    >
      {loaded.ok ? (
        <DeskLeadsClient
          csrfToken={staff.csrfToken}
          title="Event Management Enquiries"
          endpoint="/api/desk/enquiries"
          idFieldName="enquiryId"
          listPropName="enquiries"
          initialItems={loaded.data.map((r) => ({
            id: r.id,
            name: r.name,
            phone: r.phone,
            email: r.email,
            subjectLabel: r.eventType,
            metaLabel: [r.city, r.eventDate].filter(Boolean).join(" · ") || null,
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
