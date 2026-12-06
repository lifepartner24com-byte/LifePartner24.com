import { notFound } from "next/navigation";
import { PublicShell } from "@/components/SiteChrome";
import { fetchBackendSsr } from "@/lib/backendClient";
import { isTemporaryDeploymentMode } from "@/lib/deployment";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();

  let page: {
    id: string;
    slug: string;
    locale: string;
    title: string;
    bodyMd: string;
    updatedAt: number;
  } | null = null;
  if (isTemporaryDeploymentMode()) {
    page = {
      id: "preview-about",
      slug: "about",
      locale: "en",
      title: "About Lifepartner24",
      bodyMd:
        "Lifepartner24 is a privacy-first matrimonial platform in Hyderabad, offering personally guided matchmaking and family introductions.\n\nPublic profile services, verification records and submitted information remain unavailable while this temporary preview is active.",
      updatedAt: 0,
    };
  } else {
    const res = await fetchBackendSsr<{ page: typeof page }>(
      "/api/internal/ssr/public/page/about?locale=en",
    );
    page = res.page;
  }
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
