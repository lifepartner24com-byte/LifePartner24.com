"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { BusyButtonContent } from "./UiPrimitives";

export function MemberLoginClient({ nextUrl = "/account" }: { nextUrl?: string }) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest<{ accountId: string }>("/api/auth/login", {
        method: "POST",
        body: {
          identifier: identifier.trim(),
          password,
          rememberMe,
        },
      });
      const safeNext =
        nextUrl.startsWith("/") && !nextUrl.startsWith("//") && !nextUrl.startsWith("/admin")
          ? nextUrl
          : "/account";
      router.push(safeNext);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email/mobile or password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="lp-card mx-auto max-w-md p-7 sm:p-10">
      <p className="lp-eyebrow">Member Portal</p>
      <h1 className="mt-2 !text-3xl">Welcome Back</h1>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">
        Sign in with your registered email address or mobile number.
      </p>

      {error ? (
        <div role="alert" className="lp-alert-error mt-5">
          {error}
        </div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
        <label className="lp-label">
          Email or Mobile Number
          <div className="relative mt-1.5">
            <Mail
              className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="text"
              required
              autoComplete="username"
              placeholder="name@example.com or 98765 43210"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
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

        <div className="flex items-center justify-between gap-2 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 text-[var(--ink-secondary)]">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            <span>Remember me</span>
          </label>

          <Link
            href="/forgot-password"
            className="font-medium text-[var(--accent-gold-text)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
          >
            Forgot password?
          </Link>
        </div>

        <button type="submit" disabled={busy} className="lp-btn lp-btn-primary w-full">
          <BusyButtonContent busy={busy} idleLabel="Sign In" busyLabel="Signing in..." />
        </button>
      </form>

      <div className="mt-6 border-t border-[var(--border-subtle)] pt-5 text-center text-sm text-[var(--ink-secondary)]">
        New to Lifepartner24?{" "}
        <Link
          href="/register"
          className="font-semibold text-[var(--accent-gold-text)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
        >
          Register Now
        </Link>
      </div>
    </div>
  );
}
