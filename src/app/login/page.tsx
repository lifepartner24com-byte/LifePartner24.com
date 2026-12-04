import { redirect } from "next/navigation";
import { MemberLoginClient } from "@/components/MemberLoginClient";
import { PublicShell } from "@/components/SiteChrome";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function MemberLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const [{ navVisibility, isMemberSignedIn }, query] = await Promise.all([
    loadPublicShellContext(),
    searchParams,
  ]);

  if (isMemberSignedIn) {
    redirect("/account");
  }

  return (
    <PublicShell navVisibility={navVisibility} isMemberSignedIn={false}>
      <div className="py-6">
        <MemberLoginClient nextUrl={query.next} />
      </div>
    </PublicShell>
  );
}
