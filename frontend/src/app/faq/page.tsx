import { notFound } from "next/navigation";
import { PublicShell } from "@/components/SiteChrome";
import { fetchBackendSsr } from "@/lib/backendClient";
import { isTemporaryDeploymentMode } from "@/lib/deployment";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function FaqPage() {
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();
  let faqs: Array<{
    id: string;
    category: string;
    question: string;
    answerMd: string;
    sortOrder: number;
  }> = [];
  if (isTemporaryDeploymentMode()) {
    faqs = [
      {
        id: "preview-faq-1",
        category: "General",
        question: "Is registration available in this preview?",
        answerMd:
          "Registration and account services are disabled in this temporary public preview.",
        sortOrder: 1,
      },
      {
        id: "preview-faq-2",
        category: "Privacy",
        question: "Will a preview submission be stored?",
        answerMd:
          "No. Temporary preview mode does not store user details, registrations or enquiries.",
        sortOrder: 2,
      },
    ];
  } else {
    const res = await fetchBackendSsr<{ faqs: typeof faqs }>(
      "/api/internal/ssr/public/faqs?locale=en",
    );
    faqs = res.faqs;
  }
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
