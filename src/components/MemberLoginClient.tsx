"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Phone } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { TurnstileField } from "./TurnstileField";
import { BusyButtonContent, PulsingStatusDot } from "./UiPrimitives";

export function MemberLoginClient({ nextUrl = "/account" }: { nextUrl?: string }) {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devNotice, setDevNotice] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const sendOtp = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setDevNotice(null);
    if (!turnstileToken) {
      setError("Please complete the verification check first.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ challengeId: string; devCode?: string }>(
        "/api/auth/otp/send",
        {
          method: "POST",
          body: { phone, turnstileToken },
        },
      );
      setChallengeId(res.challengeId);
      setCooldown(60);
      if (res.devCode) {
        setDevNotice(`Local verification mode OTP: ${res.devCode}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP.");
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!challengeId) return;
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ isNewAccount: boolean }>("/api/auth/otp/verify", {
        method: "POST",
        body: { challengeId, phone, code: code.trim() },
      });
      const safeNext = nextUrl.startsWith("/account") ? nextUrl : "/account";
      router.push(res.isNewAccount && safeNext === "/account" ? "/account/profiles/new" : safeNext);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-md rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-[var(--shadow-card)] sm:p-9">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
        Member Portal
      </p>
      <h1 className="mt-2 font-display text-3xl font-semibold">
        {challengeId ? "Enter Verification Code" : "Sign In with Mobile OTP"}
      </h1>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">
        {challengeId
          ? "Enter the 6-digit code sent to your mobile number."
          : "Enter your Indian mobile number to register a profile or view your active case."}
      </p>

      {error ? (
        <div
          role="alert"
          className="mt-4 rounded-xl border border-[var(--status-danger)]/40 bg-red-500/10 p-3 text-sm text-[var(--status-danger)]"
        >
          {error}
        </div>
      ) : null}

      {devNotice ? (
        <div
          role="status"
          className="mt-4 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] p-3 text-xs font-mono text-[var(--ink-primary)]"
        >
          {devNotice}
        </div>
      ) : null}

      {!challengeId ? (
        <form onSubmit={(e) => void sendOtp(e)} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">
            Mobile Number (India)
            <div className="relative mt-1.5">
              <Phone
                className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="tel"
                required
                autoComplete="tel"
                inputMode="tel"
                placeholder="98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2.5 pr-3.5 pl-10 text-sm"
              />
            </div>
          </label>

          <TurnstileField value={turnstileToken} onChange={setTurnstileToken} />

          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
          >
            <BusyButtonContent busy={busy} idleLabel="Send OTP" busyLabel="Sending OTP..." />
          </button>
        </form>
      ) : (
        <form onSubmit={(e) => void verifyOtp(e)} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">
            6-Digit OTP
            <div className="relative mt-1.5">
              <KeyRound
                className="pointer-events-none absolute top-3 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="text"
                required
                pattern="\d{6}"
                maxLength={6}
                autoComplete="one-time-code"
                inputMode="numeric"
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2.5 pr-3.5 pl-10 font-mono text-base tracking-[0.35em]"
              />
            </div>
          </label>

          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[var(--ink-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--bg-surface)] hover:opacity-90 disabled:opacity-50"
          >
            <BusyButtonContent busy={busy} idleLabel="Verify & Sign In" busyLabel="Verifying..." />
          </button>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
            <button
              type="button"
              onClick={() => {
                setChallengeId(null);
                setCode("");
              }}
              className="underline"
            >
              Change number
            </button>
            {cooldown > 0 ? (
              <PulsingStatusDot label={`Resend available in ${cooldown}s`} />
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void sendOtp()}
                className="font-semibold underline disabled:opacity-50"
              >
                Resend OTP
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
