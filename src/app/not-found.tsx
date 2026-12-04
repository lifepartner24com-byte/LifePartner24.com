import Link from "next/link";
import { BRAND_CONTACT } from "@/lib/format";

export default function NotFoundPage() {
  return (
    <main id="main-content" className="mx-auto max-w-xl px-4 py-20 text-center">
      <section className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-card)] sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
          404 · Page Not Available
        </p>
        <h1 className="mt-2 font-display font-semibold">Page Not Found</h1>
        <p className="mt-3 text-sm text-[var(--ink-secondary)]">
          This page does not exist or has not been published yet. For assistance, call our
          registration desk at{" "}
          <a href={BRAND_CONTACT.phones[0].href} className="font-semibold underline">
            {BRAND_CONTACT.phones[0].display}
          </a>
          .
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-sm font-semibold text-[var(--bg-surface)]"
          >
            Back to Home
          </Link>
          <Link
            href="/contact"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] px-5 py-2 text-sm font-semibold"
          >
            Contact Us
          </Link>
        </div>
      </section>
    </main>
  );
}
