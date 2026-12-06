import { notFound } from "next/navigation";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";
import { getSsrAnonymousPrincipal } from "@/server/auth/ssr";
import { getPublishedContentPage } from "@/server/dal";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const [{ navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken }, anon] =
    await Promise.all([loadPublicShellContext(), getSsrAnonymousPrincipal()]);
  const page = getPublishedContentPage(anon, "about", "en");
  if (!page) {
    notFound();
  }

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <article className="lp-card mx-auto max-w-3xl p-7 sm:p-10">
        <h1 className="font-display text-3xl font-semibold sm:text-4xl">{page.title}</h1>
        <div className="mt-6 space-y-4 text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
          {page.bodyMd.split(/\n\n+/).map((para, idx) => (
            <p key={idx}>{para}</p>
          ))}
        </div>
      </article>
    </PublicShell>
  );
}
