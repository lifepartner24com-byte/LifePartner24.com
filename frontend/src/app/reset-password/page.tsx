"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Eye, EyeOff } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { BusyButtonContent } from "@/components/UiPrimitives";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!token) {
      setError("Invalid or missing password reset token.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await apiRequest("/api/auth/reset-password", {
        method: "POST",
        body: { token, newPassword, confirmPassword },
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lp-card mx-auto max-w-md p-7 sm:p-10">
      <p className="lp-eyebrow">Password Recovery</p>
      <h1 className="mt-2 !text-3xl">Choose a New Password</h1>

      {done ? (
        <div className="mt-5 space-y-4">
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] p-4 text-sm text-[var(--ink-primary)]">
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-success)]"
              aria-hidden="true"
            />
            <p>Your password has been updated. You can now sign in with your new password.</p>
          </div>
          <Link href="/login" className="lp-btn lp-btn-primary w-full">
            Sign In
          </Link>
        </div>
      ) : (
        <>
          {error ? (
            <div role="alert" className="lp-alert-error mt-5">
              {error}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
            <label className="lp-label">
              New Password *
              <div className="relative mt-1.5">
                <input
                  type={showPass ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="lp-input !mt-0 pr-11"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label={showPass ? "Hide password" : "Show password"}
                  className="absolute top-2 right-2 rounded-lg p-2 text-[var(--ink-muted)]"
                >
                  {showPass ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            <label className="lp-label">
              Confirm New Password *
              <input
                type={showPass ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="lp-input"
              />
            </label>

            <button type="submit" disabled={busy} className="lp-btn lp-btn-primary w-full">
              <BusyButtonContent busy={busy} idleLabel="Update Password" busyLabel="Updating..." />
            </button>
          </form>
        </>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <main id="main-content" className="lp-container py-14 sm:py-20">
      <Suspense fallback={<div className="lp-card mx-auto max-w-md p-8 text-center text-sm">Loading...</div>}>
        <ResetPasswordForm />
      </Suspense>
    </main>
  );
}
