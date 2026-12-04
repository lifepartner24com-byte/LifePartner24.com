"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { BusyButtonContent } from "@/components/UiPrimitives";

export default function DeskMfaPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiRequest("/api/desk/auth/mfa", {
        method: "POST",
        body: { code: code.trim() },
      });
      router.push("/desk/queue");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid MFA code.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main-content" className="mx-auto max-w-md px-4 py-16">
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)] sm:p-9">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          <span>Step 2 · Two-Factor Authentication</span>
        </div>
        <h1 className="mt-2 font-display text-3xl font-semibold">Enter Authenticator Code</h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Enter your 6-digit TOTP code or a backup recovery code.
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
            MFA Code or Recovery Code
            <input
              type="text"
              required
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 font-mono text-base"
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--bg-surface)] disabled:opacity-50"
          >
            <BusyButtonContent busy={busy} idleLabel="Verify & Enter Desk" busyLabel="Verifying..." />
          </button>
        </form>
      </div>
    </main>
  );
}
