import { Mail, MapPin, Phone } from "lucide-react";
import { ContactFormClient } from "@/components/PublicForms";
import { CopyButton, PublicShell } from "@/components/SiteChrome";
import { BRAND_CONTACT } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function ContactPage() {
  const { navVisibility, isMemberSignedIn } = await loadPublicShellContext();

  return (
    <PublicShell navVisibility={navVisibility} isMemberSignedIn={isMemberSignedIn}>
      <div className="grid gap-8 lg:grid-cols-3">
        <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] lg:col-span-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
            Hyderabad Registration Desk
          </p>
          <h1 className="font-display text-3xl font-semibold">Contact Us</h1>

          <div className="space-y-3 pt-2 text-sm text-[var(--ink-secondary)]">
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[var(--ink-primary)]">Office Address</p>
                <p>{BRAND_CONTACT.address}</p>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Phone className="mt-1 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[var(--ink-primary)]">Telephone</p>
                <div className="mt-1 flex flex-col gap-1">
                  {BRAND_CONTACT.phones.map((ph) => (
                    <a
                      key={ph.href}
                      href={ph.href}
                      className="font-medium text-[var(--ink-primary)] underline decoration-[var(--accent-gold)]"
                    >
                      {ph.display}
                    </a>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Mail className="mt-1 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[var(--ink-primary)]">Email</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <a href={`mailto:${BRAND_CONTACT.email}`} className="underline">
                    {BRAND_CONTACT.email}
                  </a>
                  <CopyButton text={BRAND_CONTACT.email} label="Copy contact email" />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-2">
          <ContactFormClient />
        </div>
      </div>
    </PublicShell>
  );
}
