import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function ThankYouPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; ref?: string }>;
}) {
  const [{ navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken }, query] =
    await Promise.all([loadPublicShellContext(), searchParams]);
  const isEvent = query.type === "event";
  const isIntake = query.type === "intake";

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <section className="lp-card mx-auto max-w-xl p-8 text-center sm:p-10">
        <CheckCircle2
          className="mx-auto h-12 w-12 text-[var(--status-success)]"
          aria-hidden="true"
        />
        <h1 className="mt-4 !text-3xl">
          {isIntake
            ? "Profile Registration Received"
            : isEvent
              ? "Event Management Enquiry Received"
              : "Message Received"}
        </h1>
        {query.ref ? (
          <p className="mt-3 inline-block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1 font-mono text-sm font-semibold">
            Reference: {query.ref}
          </p>
        ) : null}
        <p className="mt-4 text-sm text-[var(--ink-secondary)]">
          {isIntake
            ? "Our team will call your registered mobile number during office hours to verify details, confirm consent, and explain membership options."
            : "Thank you for contacting Lifepartner24. Our Hyderabad team will review your submission and follow up."}
        </p>

        <div className="mt-7 flex flex-wrap justify-center gap-3">
          {isMemberSignedIn ? (
            <Link href="/account" className="lp-btn lp-btn-primary lp-btn-sm">
              Go to My Account
            </Link>
          ) : null}
          <Link href="/" className="lp-btn lp-btn-secondary lp-btn-sm">
            Back to Home
          </Link>
        </div>
      </section>
    </PublicShell>
  );
}
