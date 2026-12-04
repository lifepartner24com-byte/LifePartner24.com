"use client";

import Link from "next/link";
import { AlertTriangle } from "lucide-react";

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="mx-auto max-w-xl px-4 py-20 text-center">
      <section
        role="alert"
        className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 shadow-[var(--shadow-card)] sm:p-10"
      >
        <AlertTriangle
          className="mx-auto h-10 w-10 text-[var(--status-warning)]"
          aria-hidden="true"
        />
        <h1 className="mt-3 font-display font-semibold">Something Went Wrong</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          We could not complete that request right now. No payment or sensitive personal data was
          changed.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-sm font-semibold text-[var(--bg-surface)]"
          >
            Try Again
          </button>
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] px-5 py-2 text-sm font-semibold"
          >
            Back to Home
          </Link>
        </div>
      </section>
    </main>
  );
}
