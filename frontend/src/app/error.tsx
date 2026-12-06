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
      <section role="alert" className="lp-card p-8 sm:p-10">
        <AlertTriangle
          className="mx-auto h-10 w-10 text-[var(--status-warning)]"
          aria-hidden="true"
        />
        <h1 className="mt-3">Something Went Wrong</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          We could not complete that request right now. No personal data was changed.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={() => reset()} className="lp-btn lp-btn-primary lp-btn-sm">
            Try Again
          </button>
          <Link href="/" className="lp-btn lp-btn-secondary lp-btn-sm">
            Back to Home
          </Link>
        </div>
      </section>
    </main>
  );
}
