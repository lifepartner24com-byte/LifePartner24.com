/**
 * The single administrator identity. Fixed by design: it is never read from
 * user input, cannot be changed through the application, and public
 * registration is blocked for this address.
 */
export const ADMIN_EMAIL = "lifepartner.com@gmail.com";

export function isAdminEmail(email: string): boolean {
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}
