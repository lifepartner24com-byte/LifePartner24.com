"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Eye, EyeOff, Lock, LockKeyhole, Mail } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { BusyButtonContent } from "@/components/UiPrimitives";

export default function AdminLoginPage() {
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
      window.location.assign("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid administrator credentials.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main
      id="main-content"
      className="flex min-h-screen items-center justify-center bg-gradient-to-br from-[#f7f6ed] via-[#f1efe4] to-[#e9e3d0] px-4 py-12"
    >
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]">
        <div className="bg-[#232229] px-7 py-6 text-white sm:px-9">
          <div className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.16em] text-[#ded1a3] uppercase">
            <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Administrator Desk</span>
          </div>
          <h1 className="mt-2 !text-3xl !text-white">Admin Sign In</h1>
          <p className="mt-1.5 text-sm text-white/75">
            Sign in with your provisioned administrator credentials.
          </p>
        </div>

        <div className="p-7 sm:p-9">
          {error ? (
            <div role="alert" className="lp-alert-error mb-5">
              {error}
            </div>
          ) : null}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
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
                  placeholder="Admin email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="lp-input !mt-0 pl-10"
                />
              </div>
            </label>

            <label className="lp-label">
              Password
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <input
                  type={showPass ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="lp-input !mt-0 pr-11 pl-10"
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
      </div>
    </main>
  );
}
