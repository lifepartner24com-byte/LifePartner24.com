import { notFound } from "next/navigation";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";
import { getSsrAnonymousPrincipal } from "@/server/auth/ssr";
import { listPublishedFaqs } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function FaqPage() {
  const [{ navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken }, anon] =
    await Promise.all([loadPublicShellContext(), getSsrAnonymousPrincipal()]);
  const faqs = listPublishedFaqs(anon, "en");
  if (faqs.length === 0) {
    notFound();
  }

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="lp-card p-7">
          <h1 className="font-display text-3xl font-semibold">Frequently Asked Questions</h1>
        </header>

        <div className="space-y-3">
          {faqs.map((faq) => (
            <details
              key={faq.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
            >
              <summary className="cursor-pointer font-semibold text-[var(--ink-primary)]">
                {faq.question}
              </summary>
              <div className="mt-3 space-y-2 text-sm text-[var(--ink-secondary)]">
                {faq.answerMd.split(/\n\n+/).map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>
            </details>
          ))}
        </div>
      </div>
    </PublicShell>
  );
}
