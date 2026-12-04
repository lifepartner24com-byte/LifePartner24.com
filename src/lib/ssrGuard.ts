import { notFound } from "next/navigation";
import { ForbiddenError, NotFoundError } from "@/server/dal";

export function runSsrLoader<T>(
  fn: () => T,
): { ok: true; data: T } | { ok: false; deniedMessage: string } {
  try {
    return { ok: true, data: fn() };
  } catch (err) {
    if (err instanceof NotFoundError) {
      notFound();
    }
    if (err instanceof ForbiddenError) {
      return { ok: false, deniedMessage: err.message };
    }
    throw err;
  }
}
