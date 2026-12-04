import { EventEnquiryFormClient } from "@/components/PublicForms";
import { PublicShell } from "@/components/SiteChrome";
import { BRAND_CONTACT } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function EventManagementPage() {
  const { navVisibility, isMemberSignedIn } = await loadPublicShellContext();

  return (
    <PublicShell navVisibility={navVisibility} isMemberSignedIn={isMemberSignedIn}>
      <div className="space-y-8">
        <header className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)] sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
            Lifepartner24 Services
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">
            Event Management
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-[var(--ink-secondary)] sm:text-base">
            Planning an engagement, wedding reception, or family ceremony? Share your requirements
            below or call our Hyderabad desk directly at{" "}
            <a href={BRAND_CONTACT.phones[0].href} className="font-semibold underline">
              {BRAND_CONTACT.phones[0].display}
            </a>{" "}
            or{" "}
            <a href={BRAND_CONTACT.phones[1].href} className="font-semibold underline">
              {BRAND_CONTACT.phones[1].display}
            </a>
            .
          </p>
        </header>

        <EventEnquiryFormClient />
      </div>
    </PublicShell>
  );
}
