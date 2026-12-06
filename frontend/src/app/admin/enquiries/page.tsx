import { AdminEnquiriesClient } from "@/components/AdminEnquiriesClient";
import { AdminShell } from "@/components/AdminShell";
import { AccessDeniedCard } from "@/components/UiPrimitives";
import { loadAdminSsrPage } from "@/lib/adminSsr";

export const dynamic = "force-dynamic";

export default async function AdminEnquiriesPage() {
  const loaded = await loadAdminSsrPage<{
    enquiries: Array<{
      id: string;
      name: string;
      phone: string;
      email: string | null;
      eventType: string;
      eventDate: string | null;
      city: string | null;
      message: string;
      status: string;
      notes: string | null;
      createdAt: number;
    }>;
    messages: Array<{
      id: string;
      name: string;
      phone: string;
      email: string | null;
      topic: string;
      message: string;
      status: string;
      notes: string | null;
      createdAt: number;
    }>;
  }>("/api/internal/ssr/admin/enquiries");

  return (
    <AdminShell
      csrfToken={loaded.shell.csrfToken}
      adminName={loaded.shell.adminName}
      adminEmail={loaded.shell.adminEmail}
    >
      {loaded.ok ? (
        <AdminEnquiriesClient
          csrfToken={loaded.shell.csrfToken}
          initialEnquiries={loaded.data.enquiries.map((r) => ({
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
          initialMessages={loaded.data.messages.map((r) => ({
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
    </AdminShell>
  );
}
