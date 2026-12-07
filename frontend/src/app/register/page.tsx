import { redirect } from "next/navigation";
import { MemberRegisterClient } from "@/components/MemberRegisterClient";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken }, query] =
    await Promise.all([loadPublicShellContext(), searchParams]);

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
        <MemberRegisterClient initialErrorCode={query.error} />
      </div>
    </PublicShell>
  );
}
