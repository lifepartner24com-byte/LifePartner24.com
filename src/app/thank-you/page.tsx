import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import { FraudNoticeCard, PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function ThankYouPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; ref?: string }>;
}) {
  const [{ navVisibility, isMemberSignedIn }, query] = await Promise.all([
    loadPublicShellContext(),
    searchParams,
  ]);
  const isEvent = query.type === "event";
  const isIntake = query.type === "intake";

  return (
    <PublicShell navVisibility={navVisibility} isMemberSignedIn={isMemberSignedIn}>
      <section className="mx-auto max-w-2xl rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center shadow-[var(--shadow-card)] sm:p-10">
        <CheckCircle2
          className="mx-auto h-12 w-12 text-[var(--status-success)]"
          aria-hidden="true"
        />
        <h1 className="mt-4 font-display text-3xl font-semibold">
          {isIntake
            ? "Stage 1 Registration Received"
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
            ? "Our registration desk will call the registered phone number during office hours to verify details and consent."
            : "Thank you for contacting Lifepartner24. Our Hyderabad desk will review your submission and follow up."}
        </p>

        <div className="mt-6 text-left">
          <FraudNoticeCard compact />
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          {isMemberSignedIn ? (
            <Link
              href="/account"
              className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-sm font-semibold text-[var(--bg-surface)]"
            >
              Go to My Account
            </Link>
          ) : null}
          <Link
            href="/"
            className="inline-flex min-h-[42px] items-center rounded-xl border border-[var(--border-subtle)] px-5 py-2 text-sm font-semibold"
          >
            Back to Home
          </Link>
        </div>
      </section>
    </PublicShell>
  );
}
