import Link from "next/link";
import { ArrowRight, CalendarHeart, LockKeyhole, Phone, PhoneCall, ShieldCheck, Users } from "lucide-react";
import { PublicShell } from "@/components/SiteChrome";
import { BRAND_CONTACT } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";
import { getSsrAnonymousPrincipal } from "@/server/auth/ssr";
import { getPublicLookups } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ navVisibility, isMemberSignedIn }, anon] = await Promise.all([
    loadPublicShellContext(),
    getSsrAnonymousPrincipal(),
  ]);
  const lookups = getPublicLookups(anon);
  const hinduCastes = (lookups.caste ?? []).slice(0, 6);
  const christianDenoms = (lookups.denomination ?? []).slice(0, 5);

  return (
    <PublicShell navVisibility={navVisibility} isMemberSignedIn={isMemberSignedIn}>
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)] sm:p-12">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
          {BRAND_CONTACT.communities}
        </p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-semibold tracking-tight sm:text-5xl">
          {BRAND_CONTACT.tagline}
        </h1>
        <p className="mt-4 max-w-2xl text-base text-[var(--ink-secondary)] sm:text-lg">
          Lifepartner24 Matrimony is a confidential, registration-desk-assisted service based in
          Hyderabad. Profiles are never listed publicly — every introduction is screened and
          coordinated only after verified mutual consent.
        </p>

        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link
            href={isMemberSignedIn ? "/account/profiles/new" : "/login"}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-6 py-3 text-sm font-semibold text-[var(--bg-surface)] hover:opacity-90"
          >
            <span>{isMemberSignedIn ? "Register a Profile" : "Register / Member Login"}</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link
            href="/how-it-works"
            className="inline-flex min-h-[46px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-5 py-3 text-sm font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-gold)]"
          >
            How It Works
          </Link>
        </div>

        <div className="mt-8 grid gap-4 border-t border-[var(--border-subtle)] pt-6 sm:grid-cols-3">
          <div className="flex items-start gap-3">
            <LockKeyhole className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">Zero Public Browsing</p>
              <p className="text-xs text-[var(--ink-secondary)]">
                No open search directory, public photos, or unsolicited chats.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <PhoneCall className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">Subject Consent Verified</p>
              <p className="text-xs text-[var(--ink-secondary)]">
                Our registration desk speaks directly with the person concerned before listing or
                sharing contact details.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">Offline Fee Verification</p>
              <p className="text-xs text-[var(--ink-secondary)]">
                No online payment links or gateways anywhere on this website.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-10 grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-gold-text)]">
            <Users className="h-4 w-4" aria-hidden="true" />
            <span>Communities We Serve</span>
          </div>
          <h2 className="mt-2 font-display text-2xl font-semibold">
            {BRAND_CONTACT.communities}
          </h2>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Structured registration options support community preferences across Telangana, Andhra
            Pradesh, and families across India:
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-primary)]">
                Hindu Communities
              </p>
              <ul className="mt-2 space-y-1 text-xs text-[var(--ink-secondary)]">
                {hinduCastes.map((item) => (
                  <li key={item.id}>• {item.labelEn}</li>
                ))}
                <li>• And all Hindu communities (specify option supported)</li>
              </ul>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-primary)]">
                Christian Denominations
              </p>
              <ul className="mt-2 space-y-1 text-xs text-[var(--ink-secondary)]">
                {christianDenoms.map((item) => (
                  <li key={item.id}>• {item.labelEn}</li>
                ))}
                <li>• And all Christian denominations (specify option supported)</li>
              </ul>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-6 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--accent-gold-text)]">
              <CalendarHeart className="h-4 w-4" aria-hidden="true" />
              <span>Dedicated Service</span>
            </div>
            <h2 className="mt-2 font-display text-2xl font-semibold">Event Management</h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              In addition to matrimony services, Lifepartner24 coordinates Event Management enquiries
              for engagements, family celebrations, and ceremony planning.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/event-management"
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--bg-surface)] hover:opacity-90"
            >
              <span>Enquire About Event Management</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex min-h-[42px] items-center rounded-xl border border-[var(--border-subtle)] px-4 py-2.5 text-sm font-semibold hover:border-[var(--accent-gold)]"
            >
              Contact Hyderabad Desk
            </Link>
          </div>
        </div>
      </section>

      <section className="mt-10 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-2xl font-semibold">
              Speak Directly with Our Registration Desk
            </h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">{BRAND_CONTACT.address}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            {BRAND_CONTACT.phones.map((ph) => (
              <a
                key={ph.href}
                href={ph.href}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-4 py-2 text-sm font-semibold text-[var(--ink-primary)]"
              >
                <Phone className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
                <span>{ph.display}</span>
              </a>
            ))}
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
