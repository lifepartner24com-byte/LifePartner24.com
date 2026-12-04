"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, LockKeyhole } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { BusyButtonContent } from "@/components/UiPrimitives";

export default function DeskLoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest("/api/desk/auth/login", {
        method: "POST",
        body: { username, password },
      });
      router.push("/desk/mfa");
      router.refresh();
    } catch {
      // Generic authentication message only (no enumeration)
      setError("Invalid credentials. Please verify your username, password, and Access session.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main-content" className="mx-auto max-w-md px-4 py-16">
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)] sm:p-9">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
          <LockKeyhole className="h-4 w-4" aria-hidden="true" />
          <span>Lifepartner24 Staff Desk</span>
        </div>
        <h1 className="mt-2 font-display text-3xl font-semibold">Staff Sign In</h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Protected by Cloudflare Access + Password + Hardware/App TOTP MFA.
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--status-danger)]/40 bg-red-500/10 p-3 text-sm text-[var(--status-danger)]"
          >
            {error}
          </div>
        ) : null}

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          <label className="block text-sm font-medium">
            Username
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
            />
          </label>

          <label className="block text-sm font-medium">
            Password
            <div className="relative mt-1.5 flex">
              <input
                type={showPass ? "text" : "password"}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2.5 pr-11 pl-3.5 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                aria-label={showPass ? "Hide password" : "Show password"}
                className="absolute top-2 right-2 rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-surface-subtle)]"
              >
                {showPass ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </label>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--bg-surface)] disabled:opacity-50"
          >
            <BusyButtonContent busy={busy} idleLabel="Continue to MFA" busyLabel="Checking..." />
          </button>
        </form>
      </div>
    </main>
  );
}
