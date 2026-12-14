import { redirect } from "next/navigation";
import { fetchBackendSsr } from "@/lib/backendClient";
import type { PublicNavVisibility } from "@/lib/contracts";
import { isTemporaryDeploymentMode } from "@/lib/deployment";

export async function loadPublicShellContext(options?: {
  allowWithoutStage1?: boolean;
}): Promise<{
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
  let payload: {
    navVisibility: PublicNavVisibility;
    isMemberSignedIn: boolean;
    isAdminSignedIn: boolean;
    requiresStage1?: boolean;
    csrfToken: string | null;
  };
  try {
    payload = await fetchBackendSsr<{
      navVisibility: PublicNavVisibility;
      isMemberSignedIn: boolean;
      isAdminSignedIn: boolean;
      requiresStage1?: boolean;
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

  if (payload.requiresStage1 && !options?.allowWithoutStage1) {
    redirect("/account/profiles/new");
  }

  return payload;
}
