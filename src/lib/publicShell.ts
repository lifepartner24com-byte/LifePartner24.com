import {
  getSsrAnonymousPrincipal,
  getSsrMemberSession,
  getSsrStaffSession,
} from "@/server/auth/ssr";
import { getPublicNavVisibility, type PublicNavVisibility } from "@/server/dal";
import { isTemporaryDeploymentMode } from "@/server/config/deployment";

export async function loadPublicShellContext(): Promise<{
  navVisibility: PublicNavVisibility;
  isMemberSignedIn: boolean;
  isAdminSignedIn: boolean;
  csrfToken: string | null;
}> {
  if (isTemporaryDeploymentMode()) {
    return {
      navVisibility: {
        about: true,
        plans: true,
        faq: true,
        successStories: false,
      },
      isMemberSignedIn: false,
      isAdminSignedIn: false,
      csrfToken: null,
    };
  }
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
