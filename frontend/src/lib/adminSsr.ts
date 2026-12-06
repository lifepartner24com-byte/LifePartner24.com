import { notFound, redirect } from "next/navigation";
import {
  fetchBackendSsr,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from "@/lib/backendClient";

export interface AdminSsrShell {
  csrfToken: string;
  adminName: string;
  adminEmail: string;
}

export async function loadAdminSsrPage<T>(
  path: string,
): Promise<
  | { shell: AdminSsrShell; ok: true; data: T }
  | { shell: AdminSsrShell; ok: false; deniedMessage: string }
> {
  try {
    const res = await fetchBackendSsr<AdminSsrShell & { data: T }>(path);
    return {
      shell: {
        csrfToken: res.csrfToken,
        adminName: res.adminName,
        adminEmail: res.adminEmail,
      },
      ok: true,
      data: res.data,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      redirect("/admin/login");
    }
    if (err instanceof NotFoundError) {
      notFound();
    }
    if (err instanceof ForbiddenError) {
      return {
        shell: {
          csrfToken: "",
          adminName: "Administrator",
          adminEmail: "",
        },
        ok: false,
        deniedMessage: err.message,
      };
    }
    throw err;
  }
}
