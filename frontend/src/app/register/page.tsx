import { redirect } from "next/navigation";
import { MemberRegisterClient } from "@/components/MemberRegisterClient";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();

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
        <MemberRegisterClient />
      </div>
    </PublicShell>
  );
}
