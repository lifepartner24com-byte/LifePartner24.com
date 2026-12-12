"use client";

import { useState } from "react";
import { WeddingRingsSpinner } from "./UiPrimitives";

export function mapGoogleOAuthError(code?: string): string | null {
  switch (code) {
    case "google_not_configured":
      return "Google sign-in is not configured yet on this server. Please use email and password or add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.";
    case "google_cancelled":
      return "Google sign-in was cancelled.";
    case "google_state_invalid":
      return "Your Google sign-in session expired. Please try again.";
    case "google_email_unverified":
      return "Your Google account email is not verified. Please use a verified Google account.";
    case "google_failed":
      return "Could not complete Google sign-in. Please try again.";
    default:
      return null;
  }
}

export function GoogleSignInButton({
  source,
  nextUrl = "/account",
  label = "Continue with Google",
  hideDivider = false,
}: {
  source: "login" | "register";
  nextUrl?: string;
  label?: string;
  hideDivider?: boolean;
}) {
  const [connecting, setConnecting] = useState(false);
  const params = new URLSearchParams({ source });
  if (nextUrl && nextUrl.startsWith("/") && !nextUrl.startsWith("//") && !nextUrl.startsWith("/admin")) {
    params.set("next", nextUrl);
  }

  return (
    <div className="mt-5">
      <a
        href={`/api/auth/google?${params.toString()}`}
        onClick={() => setConnecting(true)}
        aria-busy={connecting}
        className={`flex w-full items-center justify-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-primary)] shadow-sm transition hover:border-[var(--accent-gold)] hover:bg-[var(--bg-surface-subtle)] ${
          connecting ? "pointer-events-none opacity-80" : ""
        }`}
      >
        {connecting ? (
          <>
            <WeddingRingsSpinner size="sm" />
            <span>Connecting to Google...</span>
          </>
        ) : (
          <>
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            <span>{label}</span>
          </>
        )}
      </a>
      {connecting ? (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[#faf9f1]/65 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-6 py-4 shadow-[var(--shadow-elevated)]">
            <WeddingRingsSpinner size="lg" />
            <p className="text-xs font-medium tracking-wide text-[var(--ink-secondary)]">
              Connecting to Google...
            </p>
          </div>
        </div>
      ) : null}
      {!hideDivider ? (
        <div className="relative my-5 flex items-center justify-center">
          <div className="w-full border-t border-[var(--border-subtle)]" />
          <span className="bg-[var(--bg-surface)] px-3 text-xs font-medium uppercase tracking-wider text-[var(--ink-muted)]">
            or
          </span>
          <div className="w-full border-t border-[var(--border-subtle)]" />
        </div>
      ) : null}
    </div>
  );
}
