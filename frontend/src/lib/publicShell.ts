import { fetchBackendSsr } from "@/lib/backendClient";
import type { PublicNavVisibility } from "@/lib/contracts";
import { isTemporaryDeploymentMode } from "@/lib/deployment";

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
  try {
    return await fetchBackendSsr<{
      navVisibility: PublicNavVisibility;
      isMemberSignedIn: boolean;
      isAdminSignedIn: boolean;
      csrfToken: string | null;
    }>("/api/internal/ssr/shell");
  } catch {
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
}
