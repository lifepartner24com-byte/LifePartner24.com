import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { ContactFormClient } from "@/components/PublicForms";
import { CopyButton, PublicShell } from "@/components/SiteChrome";
import { BRAND_CONTACT } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <header className="mx-auto max-w-2xl text-center">
        <p className="lp-eyebrow">Hyderabad office</p>
        <h1 className="mt-3">Contact Us</h1>
        <p className="mt-4 text-[var(--ink-secondary)] sm:text-lg">
          We would be glad to hear from you. Visit, call or send us a message.
        </p>
      </header>

      <div className="mt-12 grid gap-8 lg:grid-cols-[1fr_1.3fr] lg:gap-12">
        <div className="lp-card space-y-6 p-6 sm:p-8">
          <div className="flex items-start gap-3">
            <MapPin className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <h2 className="!text-lg">Office Address</h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">{BRAND_CONTACT.address}</p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Phone className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <h2 className="!text-lg">Telephone</h2>
              <div className="mt-1 flex flex-col gap-1 text-sm">
                {BRAND_CONTACT.phones.map((ph) => (
                  <a key={ph.href} href={ph.href} className="font-medium underline decoration-[var(--accent-gold)] underline-offset-4">
                    {ph.display}
                  </a>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Mail className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <h2 className="!text-lg">Email</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                <a href={`mailto:${BRAND_CONTACT.email}`} className="break-all underline decoration-[var(--accent-gold)] underline-offset-4">
                  {BRAND_CONTACT.email}
                </a>
                <CopyButton text={BRAND_CONTACT.email} label="Copy contact email" />
              </div>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <Clock className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <h2 className="!text-lg">Office Hours</h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Monday to Saturday, 9:30 AM to 7:00 PM IST
              </p>
            </div>
          </div>
        </div>

        <ContactFormClient />
      </div>
    </PublicShell>
  );
}
