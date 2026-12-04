"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/format";
import { BusyButtonContent } from "@/components/UiPrimitives";

export default function DeskSetupPage() {
  const [setupToken, setSetupToken] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    totpUri: string;
    totpSecretBase32: string;
    recoveryCodes: string[];
  } | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{
        totpUri: string;
        totpSecretBase32: string;
        recoveryCodes: string[];
      }>("/api/desk/auth/setup", {
        method: "POST",
        body: { setupToken, username, displayName, email, password },
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Setup failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main-content" className="mx-auto max-w-lg px-4 py-12">
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)]">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
          First-Run Admin Setup
        </p>
        <h1 className="mt-2 font-display text-3xl font-semibold">Initialize Staff Administrator</h1>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[var(--status-danger)]/40 bg-red-500/10 p-3 text-sm text-[var(--status-danger)]"
          >
            {error}
          </div>
        ) : null}

        {result ? (
          <div className="mt-5 space-y-4 text-xs">
            <p className="font-semibold text-[var(--status-success)]">
              Admin user created. Save these MFA credentials now — recovery codes are never shown
              again:
            </p>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono break-all">
              <p>TOTP Secret: {result.totpSecretBase32}</p>
              <p className="mt-1">URI: {result.totpUri}</p>
            </div>
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 font-mono">
              <p className="font-semibold">Recovery Codes:</p>
              <ul className="mt-1 grid grid-cols-2 gap-1">
                {result.recoveryCodes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
            <Link
              href="/desk/login"
              className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-sm font-semibold text-[var(--bg-surface)]"
            >
              Proceed to Staff Login
            </Link>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
            <label className="block text-sm font-medium">
              Bootstrap Setup Token *
              <input
                type="password"
                required
                value={setupToken}
                onChange={(e) => setSetupToken(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Username *
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Display Name *
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Staff Email *
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Strong Password (12+ chars) *
              <div className="mt-1 flex gap-2">
                <input
                  type={showPass ? "text" : "password"}
                  required
                  minLength={12}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 text-xs font-semibold"
                >
                  {showPass ? "Hide" : "Show"}
                </button>
              </div>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--bg-surface)] disabled:opacity-50"
            >
              <BusyButtonContent busy={busy} idleLabel="Create First Admin" />
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
