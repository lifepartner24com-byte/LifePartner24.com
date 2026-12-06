import Link from "next/link";
import { ClipboardList, HandHeart, PhoneCall, UserPlus, Users } from "lucide-react";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    icon: UserPlus,
    title: "Create Your Account",
    detail:
      "Register with your name, email, mobile number and a password, then share a few basic details for yourself or an adult family member.",
  },
  {
    icon: PhoneCall,
    title: "Verification Call",
    detail:
      "Our Hyderabad team calls the registered number to explain the service and speak directly with the person whose profile is being created.",
  },
  {
    icon: ClipboardList,
    title: "Complete Your Biodata",
    detail:
      "Add education, profession, family details, partner preferences and choose exactly what each part of your profile may show.",
  },
  {
    icon: Users,
    title: "Discover Compatible Matches",
    detail:
      "You first see non-identifying summaries of suitable matches. Nothing personal is shared at this stage.",
  },
  {
    icon: HandHeart,
    title: "Connect With Suitable Families",
    detail:
      "Contact details and meetings are arranged only after both sides explicitly agree.",
  },
];

export default async function HowItWorksPage() {
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();
  const ctaHref = isMemberSignedIn ? "/account" : "/register";

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <header className="mx-auto max-w-2xl text-center">
        <p className="lp-eyebrow">Our process</p>
        <h1 className="mt-3">How Lifepartner24 Works</h1>
        <p className="mt-4 text-[var(--ink-secondary)] sm:text-lg">
          A calm, private and personally guided path from your first step to a meaningful
          introduction.
        </p>
      </header>

      <ol className="mx-auto mt-12 max-w-3xl space-y-4">
        {STEPS.map(({ icon: Icon, title, detail }, i) => (
          <li key={title} className="lp-card flex gap-5 p-5 sm:p-6">
            <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[var(--accent-gold)] text-[var(--accent-gold-text)]">
              <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold tracking-wider text-[var(--accent-gold-text)]">
                STEP {i + 1}
              </p>
              <h2 className="mt-1 !text-xl">{title}</h2>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">{detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <section className="mx-auto mt-10 max-w-3xl">
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link href={ctaHref} className="lp-btn lp-btn-primary">
            {isMemberSignedIn ? "Go to My Account" : "Create Your Profile"}
          </Link>
          <Link href="/contact" className="lp-btn lp-btn-secondary">
            Ask a Question
          </Link>
        </div>
      </section>
    </PublicShell>
  );
}
