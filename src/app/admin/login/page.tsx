"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { BusyButtonContent } from "@/components/UiPrimitives";

export default function AdminLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest("/api/admin/auth/login", {
        method: "POST",
        body: { email: email.trim(), password },
      });
      router.push("/admin");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid administrator credentials.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main-content" className="lp-container py-16 sm:py-24">
      <div className="lp-card mx-auto max-w-md p-7 sm:p-10">
        <div className="flex items-center gap-2 lp-eyebrow">
          <LockKeyhole className="h-4 w-4" aria-hidden="true" />
          <span>Administrator Access</span>
        </div>
        <h1 className="mt-2 !text-3xl">Admin Sign In</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Sign in with your provisioned administrator credentials.
        </p>

        {error ? (
          <div role="alert" className="lp-alert-error mt-5">
            {error}
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
          <label className="lp-label">
            Administrator Email
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="email"
                required
                autoComplete="username"
                placeholder="lifepartner.com@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="lp-input !mt-0 pl-10"
              />
            </div>
          </label>

          <label className="lp-label">
            Password
            <div className="relative mt-1.5">
              <input
                type={showPass ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="lp-input !mt-0 pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                aria-label={showPass ? "Hide password" : "Show password"}
                className="absolute top-2 right-2 rounded-lg p-2 text-[var(--ink-muted)] hover:bg-[var(--bg-surface-subtle)]"
              >
                {showPass ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </label>

          <button type="submit" disabled={busy} className="lp-btn lp-btn-primary w-full">
            <BusyButtonContent busy={busy} idleLabel="Sign In to Admin" busyLabel="Signing in..." />
          </button>
        </form>

        <div className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-center text-xs text-[var(--ink-muted)]">
          <Link href="/" className="underline underline-offset-4 hover:text-[var(--ink-primary)]">
            Return to public website
          </Link>
        </div>
      </div>
    </main>
  );
}
