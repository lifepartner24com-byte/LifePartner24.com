import Link from "next/link";
import { BRAND_CONTACT } from "@/lib/format";

export default function NotFoundPage() {
  return (
    <main id="main-content" className="mx-auto max-w-xl px-4 py-20 text-center">
      <section className="lp-card p-8 sm:p-10">
        <p className="lp-eyebrow">404 · Page Not Available</p>
        <h1 className="mt-3">Page Not Found</h1>
        <p className="mt-3 text-sm text-[var(--ink-secondary)]">
          This page does not exist or is not currently available. For assistance, call us at{" "}
          <a
            href={BRAND_CONTACT.phones[0].href}
            className="font-semibold underline decoration-[var(--accent-gold)]"
          >
            {BRAND_CONTACT.phones[0].display}
          </a>
          .
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href="/" className="lp-btn lp-btn-primary lp-btn-sm">
            Back to Home
          </Link>
          <Link href="/contact" className="lp-btn lp-btn-secondary lp-btn-sm">
            Contact Us
          </Link>
        </div>
      </section>
    </main>
  );
}
