import { notFound } from "next/navigation";
import { ForbiddenError, NotFoundError } from "@/lib/backendClient";

export type SsrLoadResult<T> =
  | { ok: true; data: T }
  | { ok: false; deniedMessage: string };

export async function runSsrLoaderAsync<T>(
  loader: () => Promise<T>,
): Promise<SsrLoadResult<T>> {
  try {
    return { ok: true, data: await loader() };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { ok: false, deniedMessage: err.message };
    }
    if (err instanceof NotFoundError) {
      notFound();
    }
    throw err;
  }
}
