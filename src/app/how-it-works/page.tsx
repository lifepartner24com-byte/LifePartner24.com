import Link from "next/link";
import { FraudNoticeCard, PublicShell } from "@/components/SiteChrome";
import { BRAND_CONTACT } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    step: "1. Register with Mobile OTP & Short Intake",
    detail:
      "Sign in securely using your Indian mobile number and submit basic Stage 1 details for yourself or an adult family member.",
  },
  {
    step: "2. Registration Desk Verification Call",
    detail:
      "Our registration desk calls the registered number to explain the service, verify details, and speak directly with the person whose profile is being created.",
  },
  {
    step: "3. Off-Site Fee Handling & Confirmation",
    detail:
      "When applicable, fee instructions are given only on the verified registration call and recorded in our offline ledger by two separate staff members. No payment is ever taken online.",
  },
  {
    step: "4. Stage 2 Biodata, Preferences & Privacy Controls",
    detail:
      "Complete detailed education, family, horoscope (optional), partner preferences, and per-field visibility settings inside your private account.",
  },
  {
    step: "5. Curated Suggestions & Mutual-Consent Introductions",
    detail:
      "You review non-identifying match summaries first. Contact details or meetings are arranged only after both parties explicitly consent.",
  },
];

export default async function HowItWorksPage() {
  const { navVisibility, isMemberSignedIn } = await loadPublicShellContext();

  return (
    <PublicShell navVisibility={navVisibility} isMemberSignedIn={isMemberSignedIn}>
      <div className="space-y-8">
        <header className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)] sm:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
            Our Assisted Process
          </p>
          <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">
            How Lifepartner24 Works
          </h1>
          <p className="mt-3 max-w-2xl text-sm text-[var(--ink-secondary)] sm:text-base">
            Designed around privacy, family trust, and clear human coordination from first call to
            mutual introduction.
          </p>
        </header>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
            >
              <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
                {item.step}
              </h2>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">{item.detail}</p>
            </div>
          ))}
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-2xl font-semibold">Age & Information Disclosure</h2>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            {BRAND_CONTACT.selfDeclaredAgeNotice} Families and individuals are encouraged to carry out
            their own independent background checks before making a marriage decision.
          </p>
          <div className="mt-5">
            <FraudNoticeCard />
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={isMemberSignedIn ? "/account/profiles/new" : "/login"}
              className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--bg-surface)]"
            >
              {isMemberSignedIn ? "Start Stage 1 Intake" : "Sign In to Begin"}
            </Link>
            <Link
              href="/contact"
              className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] px-5 py-2.5 text-sm font-semibold"
            >
              Ask a Question
            </Link>
          </div>
        </section>
      </div>
    </PublicShell>
  );
}
