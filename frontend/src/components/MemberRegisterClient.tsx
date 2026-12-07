"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { Eye, EyeOff, Lock, Mail, Phone, UserRound } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { GoogleSignInButton, mapGoogleOAuthError } from "./GoogleSignInButton";
import { TurnstileField } from "./TurnstileField";
import { BusyButtonContent } from "./UiPrimitives";

export function MemberRegisterClient({ initialErrorCode }: { initialErrorCode?: string }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => mapGoogleOAuthError(initialErrorCode));

  const handleSubmit = async (e: FormEvent) => {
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
    if (!termsAccepted) {
      setError("Please accept the Terms and Conditions and Privacy Policy.");
      return;
    }

    setBusy(true);
    try {
      await apiRequest("/api/auth/register", {
        method: "POST",
        body: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          confirmPassword,
          termsAccepted: true,
          rememberMe: true,
          turnstileToken,
          website,
        },
      });
      window.location.assign("/account/profiles/new");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete registration.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] lg:grid lg:grid-cols-12">
      <div className="relative hidden min-h-[580px] overflow-hidden bg-[#232229] lg:col-span-5 lg:flex lg:flex-col lg:justify-end">
        <Image
          src="/images/register-editorial.jpg"
          alt="Warm family consultation at our Vidya Nagar matrimony desk"
          fill
          priority
          quality={85}
          sizes="(min-width: 1024px) 460px, 100vw"
          className="object-cover object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#19181f]/90 via-[#19181f]/45 to-[#19181f]/15"
        />
        <div className="relative z-10 p-8 text-white">
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#ded1a3] uppercase">
            Private Registration
          </p>
          <h2 className="mt-2 font-display text-2xl leading-snug !text-white">
            Guided From Day One
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-white/80">
            Register in minutes. Our Vidya Nagar advisors personally verify every family before
            introductions begin.
          </p>
        </div>
      </div>

      <div className="p-7 sm:p-10 lg:col-span-7">
        <p className="lp-eyebrow">Create Account</p>
        <h1 className="mt-2 !text-3xl">Begin Your Journey</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Create a private account for yourself or a family member.
        </p>

        {error ? (
          <div role="alert" className="lp-alert-error mt-5">
            {error}
          </div>
        ) : null}

        <GoogleSignInButton source="register" />

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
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

          <fieldset className="space-y-4">
            <legend className="text-xs font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase">
              1. Account Details
            </legend>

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

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label">
                Email Address *
                <div className="relative mt-1.5">
                  <Mail
                    className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
                    aria-hidden="true"
                  />
                  <input
                    type="email"
                    required
                    maxLength={160}
                    autoComplete="email"
                    placeholder="Email address"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="lp-input !mt-0 pl-10"
                  />
                </div>
              </label>

              <label className="lp-label">
                Mobile Number *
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
                    placeholder="Mobile number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="lp-input !mt-0 pl-10"
                  />
                </div>
              </label>
            </div>
          </fieldset>

          <fieldset className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
            <legend className="text-xs font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase">
              2. Security
            </legend>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label">
                Password *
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
          </fieldset>

          <div className="space-y-4 border-t border-[var(--border-subtle)] pt-5">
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

            <TurnstileField onChange={setTurnstileToken} />

            <button type="submit" disabled={busy} className="lp-btn lp-btn-primary w-full">
              <BusyButtonContent busy={busy} idleLabel="Create Your Profile" busyLabel="Creating account..." />
            </button>
          </div>
        </form>

        <div className="mt-6 border-t border-[var(--border-subtle)] pt-5 text-center text-sm text-[var(--ink-secondary)]">
          Already have an account?{" "}
          <Link
            href="/login"
            className="font-semibold text-[var(--accent-gold-text)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
          >
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
