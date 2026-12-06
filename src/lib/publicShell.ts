import {
  getSsrAnonymousPrincipal,
  getSsrMemberSession,
  getSsrStaffSession,
} from "@/server/auth/ssr";
import { getPublicNavVisibility, type PublicNavVisibility } from "@/server/dal";

export async function loadPublicShellContext(): Promise<{
  navVisibility: PublicNavVisibility;
  isMemberSignedIn: boolean;
  isAdminSignedIn: boolean;
  csrfToken: string | null;
}> {
  const [anon, memberSession, adminSession] = await Promise.all([
    getSsrAnonymousPrincipal(),
    getSsrMemberSession(),
    getSsrStaffSession(),
  ]);
  const navVisibility = getPublicNavVisibility(anon);
  return {
    navVisibility,
    isMemberSignedIn: Boolean(memberSession),
    isAdminSignedIn: Boolean(adminSession),
    csrfToken: adminSession?.csrfToken ?? memberSession?.csrfToken ?? null,
  };
}
