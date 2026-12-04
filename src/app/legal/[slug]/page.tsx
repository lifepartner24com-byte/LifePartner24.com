import { notFound } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { PublicShell } from "@/components/SiteChrome";
import { BRAND_CONTACT } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

const LEGAL_DOCS: Record<
  string,
  {
    title: string;
    sections: Array<{ heading: string; body: string }>;
  }
> = {
  privacy: {
    title: "Privacy Notice (Draft — DPDP Act 2023)",
    sections: [
      {
        heading: "1. Data Fiduciary & Contact",
        body: `Lifepartner24 Matrimony ([legal business name — TODO(OI-04)]), operating from ${BRAND_CONTACT.address}. Contact: ${BRAND_CONTACT.email}.`,
      },
      {
        heading: "2. Purpose & Granular Consent",
        body: "Personal data (including mobile number, identity basics, optional community/caste/denomination, horoscope, income, family details, and photos) is collected solely for registration-desk-assisted matchmaking and requested Event Management coordination. Sensitive categories require explicit in-app consent and default to staff-only visibility.",
      },
      {
        heading: "3. Third-Party & Same-Phone Verification",
        body: "When an account submits a profile for an adult family member, our registration desk verifies the subject's direct awareness and listing consent by phone before listing. Details are shared with another member only after both sides consent.",
      },
      {
        heading: "4. Retention & Your Rights",
        body: "You may request data export, correction, pause, withdrawal, or deletion from your account Privacy & Data screen. Retention periods and legal-hold rules are pending final confirmation by legal counsel — TODO(OI-17).",
      },
    ],
  },
  terms: {
    title: "Terms of Service (Draft)",
    sections: [
      {
        heading: "1. Assisted Service Scope",
        body: "Lifepartner24 Matrimony provides desk-coordinated matchmaking introductions and does not guarantee marriage outcomes or verify every user-submitted document as a government authority.",
      },
      {
        heading: "2. Self-Declared Age & Eligibility",
        body: `${BRAND_CONTACT.selfDeclaredAgeNotice} Minimum self-declared age enforced at registration is 18 years for brides and 21 years for grooms.`,
      },
      {
        heading: "3. Offline Payment & Anti-Fraud Rule",
        body: BRAND_CONTACT.fraudNotice,
      },
      {
        heading: "4. Governing Law",
        body: "Governed by the laws of India with jurisdiction in Hyderabad, Telangana. Final terms subject to legal review — TODO(OI-23).",
      },
    ],
  },
  refunds: {
    title: "Refund & Cancellation Policy (Draft)",
    sections: [
      {
        heading: "1. Off-Site Fee Receipts",
        body: "Because no payments are accepted online through this website, all receipts, adjustments, and approved refunds are processed offline and recorded in the staff ledger with audit documentation.",
      },
      {
        heading: "2. Refund Eligibility Criteria",
        body: "Specific refund windows, pro-rata rules, and cancellation conditions are awaiting owner policy confirmation and legal review — TODO(OI-08 / OI-23).",
      },
    ],
  },
  cookies: {
    title: "Cookie Notice (Draft)",
    sections: [
      {
        heading: "1. Strictly Necessary Session & Security Cookies",
        body: "Lifepartner24 sets HttpOnly, SameSite session cookies (__Host-lp_sid for members; __Host-lp_staff for staff) and Cloudflare security tokens strictly required to authenticate requests and protect against abuse.",
      },
      {
        heading: "2. No Third-Party Advertising Trackers",
        body: "This application uses no third-party advertising networks or cross-site tracking beacons. Local browser storage is used only to remember your theme (light/dark) and cookie banner choice.",
      },
    ],
  },
  grievance: {
    title: "Grievance Redressal Policy (Draft)",
    sections: [
      {
        heading: "1. Grievance Officer Details",
        body: `Named Grievance Officer: [Grievance Officer Name — TODO(OI-07)]. Dedicated Email: ${BRAND_CONTACT.email}. Office: ${BRAND_CONTACT.address}. Telephone: ${BRAND_CONTACT.phones[0].display}.`,
      },
      {
        heading: "2. Redressal Timelines",
        body: "Complaints regarding privacy, inaccurate records, consent concerns, or misuse are acknowledged and reviewed within statutory timelines under Indian IT Rules and the DPDP Act 2023. Final escalation wording pending lawyer sign-off — TODO(OI-23).",
      },
    ],
  },
};

export default async function LegalDraftPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const doc = LEGAL_DOCS[slug];
  if (!doc) {
    notFound();
  }

  const { navVisibility, isMemberSignedIn } = await loadPublicShellContext();

  return (
    <PublicShell navVisibility={navVisibility} isMemberSignedIn={isMemberSignedIn}>
      <article className="mx-auto max-w-3xl space-y-6 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)] sm:p-10">
        <div
          role="note"
          className="flex items-start gap-3 rounded-xl border border-[var(--status-warning)]/50 bg-[var(--accent-gold-soft)] p-4 text-sm text-[var(--ink-primary)]"
        >
          <AlertTriangle
            className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warning)]"
            aria-hidden="true"
          />
          <p className="font-medium">
            DRAFT DOCUMENT — Pending review and final sign-off by a qualified Indian lawyer
            (OI-23). Open TODO placeholders must be populated before commercial publication.
          </p>
        </div>

        <h1 className="font-display text-3xl font-semibold sm:text-4xl">{doc.title}</h1>

        <div className="space-y-5 text-sm leading-relaxed text-[var(--ink-secondary)]">
          {doc.sections.map((sec) => (
            <section key={sec.heading}>
              <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
                {sec.heading}
              </h2>
              <p className="mt-1.5">{sec.body}</p>
            </section>
          ))}
        </div>
      </article>
    </PublicShell>
  );
}
