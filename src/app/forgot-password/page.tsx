"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { CheckCircle2, Mail } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { TurnstileField } from "@/components/TurnstileField";
import { BusyButtonContent } from "@/components/UiPrimitives";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneMsg, setDoneMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: { email: email.trim(), turnstileToken, website },
      });
      setDoneMsg(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to process request.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main id="main-content" className="lp-container py-14 sm:py-20">
      <div className="lp-card mx-auto max-w-md p-7 sm:p-10">
        <p className="lp-eyebrow">Password Recovery</p>
        <h1 className="mt-2 !text-3xl">Reset Your Password</h1>

        {doneMsg ? (
          <div className="mt-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] p-4 text-sm text-[var(--ink-primary)]">
              <CheckCircle2
                className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-success)]"
                aria-hidden="true"
              />
              <p>{doneMsg}</p>
            </div>
            <Link href="/login" className="lp-btn lp-btn-secondary w-full">
              Return to Sign In
            </Link>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Enter your registered email address and we will send you a secure link to choose a new
              password.
            </p>

            {error ? (
              <div role="alert" className="lp-alert-error mt-5">
                {error}
              </div>
            ) : null}

            <form onSubmit={(e) => void handleSubmit(e)} className="mt-6 space-y-4">
              <div className="hidden" aria-hidden="true">
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </div>

              <label className="lp-label">
                Registered Email Address
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="lp-input !mt-0 pl-10"
                  />
                </div>
              </label>

              <TurnstileField onChange={setTurnstileToken} />

              <button type="submit" disabled={busy} className="lp-btn lp-btn-primary w-full">
                <BusyButtonContent busy={busy} idleLabel="Send Reset Link" busyLabel="Sending..." />
              </button>
            </form>

            <div className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-center text-sm">
              <Link
                href="/login"
                className="font-medium text-[var(--ink-secondary)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
              >
                Back to Sign In
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
