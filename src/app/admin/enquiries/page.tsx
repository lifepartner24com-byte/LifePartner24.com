import { redirect } from "next/navigation";
import { AdminEnquiriesClient } from "@/components/AdminEnquiriesClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { runSsrLoader } from "@/lib/ssrGuard";
import { getSsrStaffSession } from "@/server/auth/ssr";
import { ADMIN_EMAIL } from "@/server/config/admin";
import { listStaffContactMessages, listStaffEnquiries } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AdminEnquiriesPage() {
  const admin = await getSsrStaffSession();
  if (!admin) redirect("/admin/login");

  const loaded = runSsrLoader(() => ({
    enquiries: listStaffEnquiries(admin.principal).map((r) => ({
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
    })),
    messages: listStaffContactMessages(admin.principal).map((r) => ({
      id: r.id,
      name: r.name,
      phone: r.phone,
      email: r.email,
      subjectLabel: r.topic,
      message: r.message,
      status: r.status,
      notes: r.notes,
      createdAt: r.createdAt,
    })),
  }));

  return (
    <AdminShell
      csrfToken={admin.csrfToken}
      adminName={admin.principal.displayName}
      adminEmail={ADMIN_EMAIL}
    >
      {loaded.ok ? (
        <AdminEnquiriesClient
          csrfToken={admin.csrfToken}
          initialEnquiries={loaded.data.enquiries}
          initialMessages={loaded.data.messages}
        />
      ) : (
        <AccessDeniedCard message={loaded.deniedMessage} />
      )}
    </AdminShell>
  );
}
