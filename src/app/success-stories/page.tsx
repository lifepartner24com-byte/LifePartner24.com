import { notFound } from "next/navigation";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";
import { getSsrAnonymousPrincipal } from "@/server/auth/ssr";
import { listPublishedSuccessStories } from "@/server/dal";
import { isTemporaryDeploymentMode } from "@/server/config/deployment";

export const dynamic = "force-dynamic";

export default async function SuccessStoriesPage() {
  const [{ navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken }, anon] =
    await Promise.all([loadPublicShellContext(), getSsrAnonymousPrincipal()]);
  const stories = listPublishedSuccessStories(anon, "en");
  if (stories.length === 0 && !isTemporaryDeploymentMode()) {
    notFound();
  }

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <div className="space-y-6">
        <header className="lp-card p-7">
          <h1 className="font-display text-3xl font-semibold">Success Stories</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Published only with recorded written consent from the families concerned.
          </p>
        </header>

        {isTemporaryDeploymentMode() ? (
          <div className="lp-card p-6 text-sm text-[var(--ink-secondary)]">
            Success stories are not displayed in this temporary public preview.
          </div>
        ) : null}

        <div className="grid gap-6 md:grid-cols-2">
          {stories.map((story) => (
            <article
              key={story.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
            >
              <h2 className="font-display text-2xl font-semibold">{story.title}</h2>
              <div className="mt-3 space-y-2 text-sm text-[var(--ink-secondary)]">
                {story.summaryMd.split(/\n\n+/).map((p, idx) => (
                  <p key={idx}>{p}</p>
                ))}
              </div>
            </article>
          ))}
        </div>
      </div>
    </PublicShell>
  );
}
