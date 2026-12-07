import { redirect } from "next/navigation";
import { MemberLoginClient } from "@/components/MemberLoginClient";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function MemberLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; mode?: string; error?: string }>;
}) {
  const [{ navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken }, query] =
    await Promise.all([loadPublicShellContext(), searchParams]);

  if (query.mode === "register") {
    redirect("/register");
  }
  if (isMemberSignedIn) {
    redirect("/account");
  }
  if (isAdminSignedIn) {
    redirect("/admin");
  }

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={false}
      isAdminSignedIn={false}
      csrfToken={csrfToken}
    >
      <div className="py-4 sm:py-8">
        <MemberLoginClient nextUrl={query.next} initialErrorCode={query.error} />
      </div>
    </PublicShell>
  );
}
