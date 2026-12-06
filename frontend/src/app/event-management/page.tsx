import Image from "next/image";
import { Flower2, Heart, Landmark, Users } from "lucide-react";
import { EventEnquiryFormClient } from "@/components/PublicForms";
import { PublicShell } from "@/components/SiteChrome";
import { BRAND_CONTACT } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

const SERVICES = [
  { icon: Heart, title: "Engagements", text: "Intimate and traditional engagement ceremonies, planned around your family customs." },
  { icon: Landmark, title: "Wedding Receptions", text: "Venue, decor and guest coordination for receptions of every size." },
  { icon: Flower2, title: "Ceremonies", text: "Thoughtful arrangements for religious and cultural ceremonies." },
  { icon: Users, title: "Family Celebrations", text: "Gatherings and milestone functions handled with care." },
];

export default async function EventManagementPage() {
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <section className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <p className="lp-eyebrow">Lifepartner24 Services</p>
          <h1 className="mt-3">Event Management</h1>
          <p className="mt-4 max-w-lg text-[var(--ink-secondary)] sm:text-lg">
            Planning an engagement, reception or family ceremony? Share your requirements and
            our Hyderabad team will call you, or reach us directly on{" "}
            <a href={BRAND_CONTACT.phones[0].href} className="font-semibold underline decoration-[var(--accent-gold)] underline-offset-4">
              {BRAND_CONTACT.phones[0].display}
            </a>{" "}
            or{" "}
            <a href={BRAND_CONTACT.phones[1].href} className="font-semibold underline decoration-[var(--accent-gold)] underline-offset-4">
              {BRAND_CONTACT.phones[1].display}
            </a>
            .
          </p>
          <div className="mt-7">
            <a href="#enquiry" className="lp-btn lp-btn-primary">Make an Enquiry</a>
          </div>
        </div>
        <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)]">
          <Image
            src="/images/event-management.jpg"
            alt="Elegant wedding stage decorated with fresh flowers and warm lights"
            width={1600}
            height={1200}
            priority
            sizes="(min-width: 1024px) 560px, 100vw"
            className="h-auto w-full"
          />
        </div>
      </section>

      <section className="mt-16">
        <h2 className="text-center">What We Help With</h2>
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {SERVICES.map(({ icon: Icon, title, text }) => (
            <li key={title} className="lp-card p-6">
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--accent-gold)] text-[var(--accent-gold-text)]">
                <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
              </span>
              <h3 className="mt-4">{title}</h3>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      <section id="enquiry" className="mx-auto mt-16 max-w-3xl scroll-mt-24">
        <EventEnquiryFormClient />
      </section>
    </PublicShell>
  );
}
