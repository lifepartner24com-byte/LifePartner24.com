import { getSsrAnonymousPrincipal, getSsrMemberSession } from "@/server/auth/ssr";
import { getPublicNavVisibility, type PublicNavVisibility } from "@/server/dal";

export async function loadPublicShellContext(): Promise<{
  navVisibility: PublicNavVisibility;
  isMemberSignedIn: boolean;
}> {
  const [anon, memberSession] = await Promise.all([
    getSsrAnonymousPrincipal(),
    getSsrMemberSession(),
  ]);
  const navVisibility = getPublicNavVisibility(anon);
  return {
    navVisibility,
    isMemberSignedIn: Boolean(memberSession),
  };
}
