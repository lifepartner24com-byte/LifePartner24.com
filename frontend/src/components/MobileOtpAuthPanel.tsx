"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, KeyRound, Lock, Mail, Phone, UserRound } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { TurnstileField } from "./TurnstileField";
import { BusyButtonContent } from "./UiPrimitives";

type OtpStep = "phone" | "code" | "setup";

function sanitizeSafeNext(nextUrl: string): string {
  return nextUrl.startsWith("/") && !nextUrl.startsWith("//") && !nextUrl.startsWith("/admin")
    ? nextUrl
    : "/account";
}

/**
 * Interactive Mobile OTP login and first-time password setup panel.
 */
export function MobileOtpAuthPanel({
  nextUrl = "/account",
  onBack,
}: {
  nextUrl?: string;
  onBack: () => void;
}) {
  const [step, setStep] = useState<OtpStep>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [setupMode, setSetupMode] = useState<"needs_registration" | "needs_password">(
    "needs_registration",
  );
  const [existingName, setExistingName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [website, setWebsite] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  const requestOtp = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{
        requested: boolean;
        resendAfterSeconds: number;
        devOtp?: string;
      }>("/api/auth/otp/request", {
        method: "POST",
        body: {
          phone: phone.trim(),
          turnstileToken,
          website,
        },
      });
      setDevOtpHint(res.devOtp ?? null);
      setResendSeconds(res.resendAfterSeconds ?? 60);
      setStep("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP.");
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<
        | { status: "signed_in"; accountId: string; fullName: string }
        | { status: "needs_password"; setupToken: string; fullName: string }
        | { status: "needs_registration"; setupToken: string }
      >("/api/auth/otp/verify", {
        method: "POST",
        body: {
          phone: phone.trim(),
          code: code.trim(),
          rememberMe,
        },
      });

      if (res.status === "signed_in") {
        window.location.assign(sanitizeSafeNext(nextUrl));
        return;
      }

      setSetupToken(res.setupToken);
      setSetupMode(res.status);
      if (res.status === "needs_password") {
        setExistingName(res.fullName);
      }
      setStep("setup");
    } catch (err) {
      setError(err instanceof Error ? err.message : "OTP verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const completeSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setError("Password must be at least 8 characters and include a letter and a number.");
      return;
    }
    if (setupMode === "needs_registration" && !termsAccepted) {
      setError("Please accept the Terms and Conditions and Privacy Policy.");
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ accountId: string; isNewUser: boolean }>(
        "/api/auth/otp/complete",
        {
          method: "POST",
          body: {
            phone: phone.trim(),
            setupToken,
            ...(setupMode === "needs_registration"
              ? {
                  fullName: fullName.trim(),
                  email: email.trim() || undefined,
                  termsAccepted: true,
                }
              : {}),
            password,
            confirmPassword,
            rememberMe,
          },
        },
      );
      window.location.assign(
        res.isNewUser ? "/account/profiles/new" : sanitizeSafeNext(nextUrl),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete account setup.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to all sign-in options</span>
        </button>
        <span className="text-[11px] font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase">
          Login with Mobile Number
        </span>
      </div>

      {error ? (
        <div role="alert" className="lp-alert-error">
          {error}
        </div>
      ) : null}

      {step === "phone" ? (
        <form onSubmit={(e) => void requestOtp(e)} className="space-y-4">
          <div className="hidden" aria-hidden="true">
            <label>
              Leave empty
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </label>
          </div>

          <label className="lp-label">
            Mobile Number (+91)
            <div className="relative mt-1.5">
              <Phone
                className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="tel"
                required
                autoComplete="tel"
                inputMode="tel"
                placeholder="10-digit mobile number"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="lp-input !mt-0 pl-10"
              />
            </div>
          </label>

          <p className="text-xs text-[var(--ink-secondary)]">
            Verify your mobile number once with a 6-digit OTP. New users will set a password so
            future sign-ins only need mobile number + password.
          </p>

          <TurnstileField onChange={setTurnstileToken} />

          <button type="submit" disabled={busy} className="lp-btn lp-btn-primary w-full">
            <BusyButtonContent busy={busy} idleLabel="Send OTP" busyLabel="Sending OTP..." />
          </button>
        </form>
      ) : null}

      {step === "code" ? (
        <form onSubmit={(e) => void verifyOtp(e)} className="space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--ink-secondary)]">
            OTP sent to <span className="font-semibold text-[var(--ink-primary)]">{phone}</span>.{" "}
            <button
              type="button"
              onClick={() => {
                setStep("phone");
                setCode("");
                setError(null);
              }}
              className="font-semibold text-[var(--accent-gold-text)] underline underline-offset-4"
            >
              Change number
            </button>
          </div>

          {devOtpHint ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
              Dev Mode OTP: <span className="font-mono font-bold tracking-widest">{devOtpHint}</span>
            </div>
          ) : null}

          <label className="lp-label">
            6-Digit OTP
            <div className="relative mt-1.5">
              <KeyRound
                className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                aria-hidden="true"
              />
              <input
                type="text"
                required
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                autoComplete="one-time-code"
                placeholder="Enter 6-digit OTP"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="lp-input !mt-0 pl-10 font-mono tracking-[0.25em]"
              />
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
              <span>Keep me signed in</span>
            </label>

            <button
              type="button"
              disabled={busy || resendSeconds > 0}
              onClick={() => void requestOtp()}
              className="font-semibold text-[var(--accent-gold-text)] underline underline-offset-4 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : "Resend OTP"}
            </button>
          </div>

          <button type="submit" disabled={busy} className="lp-btn lp-btn-primary w-full">
            <BusyButtonContent busy={busy} idleLabel="Verify OTP" busyLabel="Verifying..." />
          </button>
        </form>
      ) : null}

      {step === "setup" ? (
        <form onSubmit={(e) => void completeSetup(e)} className="space-y-4">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-950">
            {setupMode === "needs_password" ? (
              <span>
                Mobile number verified for <strong>{existingName}</strong>. Set a password so you can
                log in with your mobile number anytime.
              </span>
            ) : (
              <span>
                Mobile number verified! Enter your name and set a password to create your account.
              </span>
            )}
          </div>

          {setupMode === "needs_registration" ? (
            <>
              <label className="lp-label">
                Full Name *
                <div className="relative mt-1.5">
                  <UserRound
                    className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={100}
                    autoComplete="name"
                    placeholder="Full name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="lp-input !mt-0 pl-10"
                  />
                </div>
              </label>

              <label className="lp-label">
                Email Address (optional)
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    type="email"
                    maxLength={160}
                    autoComplete="email"
                    placeholder="Email address (optional)"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="lp-input !mt-0 pl-10"
                  />
                </div>
              </label>
            </>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="lp-label">
              Set Password *
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <input
                  type={showPass ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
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

            <label className="lp-label">
              Confirm Password *
              <div className="relative mt-1.5">
                <Lock
                  className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                  aria-hidden="true"
                />
                <input
                  type={showPass ? "text" : "password"}
                  required
                  minLength={8}
                  maxLength={128}
                  autoComplete="new-password"
                  placeholder="Confirm password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="lp-input !mt-0 pl-10"
                />
              </div>
            </label>
          </div>
          <p className="text-xs text-[var(--ink-muted)]">
            Minimum 8 characters, including at least one letter and one number.
          </p>

          {setupMode === "needs_registration" ? (
            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                required
                checked={termsAccepted}
                onChange={(e) => setTermsAccepted(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded"
              />
              <span>
                I agree to the{" "}
                <Link
                  href="/legal/terms"
                  className="font-medium text-[var(--ink-primary)] underline decoration-[var(--accent-gold)]"
                >
                  Terms and Conditions
                </Link>{" "}
                and{" "}
                <Link
                  href="/legal/privacy"
                  className="font-medium text-[var(--ink-primary)] underline decoration-[var(--accent-gold)]"
                >
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
          ) : null}

          <button type="submit" disabled={busy} className="lp-btn lp-btn-primary w-full">
            <BusyButtonContent
              busy={busy}
              idleLabel={
                setupMode === "needs_password" ? "Save Password & Sign In" : "Create Account & Continue"
              }
              busyLabel="Finishing setup..."
            />
          </button>
        </form>
      ) : null}
    </div>
  );
}
