import type { ReactNode } from "react";
import Link from "next/link";
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react";

const TONE_MAP: Record<string, string> = {
  Submitted: "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)]",
  DeskCallPending: "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]",
  Called: "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]",
  ConsentVerified: "border-[var(--status-success)]/40 bg-emerald-500/10 text-[var(--status-success)]",
  PaymentPending: "border-[var(--status-warning)]/40 bg-amber-500/10 text-[var(--status-warning)]",
  PaymentConfirmed: "border-[var(--status-success)]/40 bg-emerald-500/10 text-[var(--status-success)]",
  Approved: "border-[var(--status-success)]/40 bg-emerald-500/10 text-[var(--status-success)]",
  Stage2Open: "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]",
  Stage2Received: "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)]",
  UnderReview: "border-[var(--status-warning)]/40 bg-amber-500/10 text-[var(--status-warning)]",
  Active: "border-[var(--status-success)]/50 bg-emerald-500/15 text-[var(--status-success)]",
  MatchSuggested: "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]",
  MemberInterested: "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]",
  CounterpartyFlagged: "border-[var(--status-warning)]/40 bg-amber-500/10 text-[var(--status-warning)]",
  BothConsented: "border-[var(--status-success)]/50 bg-emerald-500/15 text-[var(--status-success)]",
  MeetingScheduled: "border-[var(--status-success)]/50 bg-emerald-500/15 text-[var(--status-success)]",
  Closed: "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--ink-muted)]",
  active: "border-[var(--status-success)]/40 bg-emerald-500/10 text-[var(--status-success)]",
  suspended: "border-[var(--status-danger)]/40 bg-red-500/10 text-[var(--status-danger)]",
  approved: "border-[var(--status-success)]/40 bg-emerald-500/10 text-[var(--status-success)]",
  pending: "border-[var(--status-warning)]/40 bg-amber-500/10 text-[var(--status-warning)]",
  rejected: "border-[var(--status-danger)]/40 bg-red-500/10 text-[var(--status-danger)]",
};

export function StatusBadge({ label }: { label: string }) {
  const cls =
    TONE_MAP[label] ??
    "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--ink-secondary)]";
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${cls}`}
    >
      {label}
    </span>
  );
}

export function EmptyStateCard({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center">
      <p className="font-display text-xl">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ink-secondary)]">{description}</p>
      {actionHref && actionLabel ? (
        <Link href={actionHref} className="lp-btn lp-btn-primary lp-btn-sm mt-5">
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}

export function AccessDeniedCard({
  title = "Access Restricted",
  message = "You do not have permission to view this page.",
  backHref = "/",
}: {
  title?: string;
  message?: string;
  backHref?: string;
}) {
  return (
    <section role="alert" className="lp-card mx-auto max-w-xl p-8 text-center">
      <ShieldAlert className="mx-auto h-10 w-10 text-[var(--status-danger)]" aria-hidden="true" />
      <h1 className="mt-3 !text-2xl">{title}</h1>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">{message}</p>
      <Link href={backHref} className="lp-btn lp-btn-primary lp-btn-sm mt-5">
        Go Back
      </Link>
    </section>
  );
}

export function WatermarkOverlay({ watermark }: { watermark: string }) {
  return (
    <div
      aria-label="Audit watermark"
      className="watermark-tile flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-2 text-xs text-[var(--ink-muted)]"
    >
      <span className="inline-flex items-center gap-1.5 font-medium">
        <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
        Restricted admin view — logged in audit trail
      </span>
      <span className="font-mono text-[11px]">{watermark}</span>
    </div>
  );
}

export function PulsingStatusDot({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-[var(--ink-secondary)]">
      <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--accent-gold)] opacity-60" />
        <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[var(--accent-gold)]" />
      </span>
      <span>{label}</span>
    </span>
  );
}

export function WeddingRingsSpinner({
  size = "md",
  label,
}: {
  size?: "sm" | "md" | "lg";
  label?: string;
}) {
  const dims =
    size === "sm" ? "h-4 w-5" : size === "lg" ? "h-12 w-16" : "h-7 w-9";
  return (
    <span className="inline-flex items-center gap-2.5" role="status" aria-live="polite">
      <svg
        viewBox="0 0 64 48"
        fill="none"
        className={`${dims} shrink-0`}
        aria-hidden="true"
      >
        {/* Left Ring + Faceted Diamond */}
        <g className="lp-ring-left">
          <polygon
            points="17,4 29,4 33,10 23,18 13,10"
            fill="#7DD3FC"
            stroke="#1E1D24"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path
            d="M13 10H33M17 4L20 10L23 18L26 10L29 4"
            stroke="#1E1D24"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <circle cx="23" cy="30" r="12" stroke="#1E1D24" strokeWidth="5.5" />
          <circle cx="23" cy="30" r="12" stroke="#F5C542" strokeWidth="3" />
        </g>

        {/* Right Gold Band (passes over at bottom intersection) */}
        <g className="lp-ring-right">
          <circle cx="41" cy="30" r="12" stroke="#1E1D24" strokeWidth="5.5" />
          <circle cx="41" cy="30" r="12" stroke="#E58B2B" strokeWidth="3" />
        </g>

        {/* Top-intersection weave: Left Ring passes over Right Ring at top */}
        <g className="lp-ring-left">
          <path
            d="M 23 18 A 12 12 0 0 1 34.4 26.2"
            stroke="#1E1D24"
            strokeWidth="5.5"
            strokeLinecap="round"
          />
          <path
            d="M 23 18 A 12 12 0 0 1 34.4 26.2"
            stroke="#F5C542"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </g>
      </svg>
      {label ? (
        <span className="text-xs font-medium tracking-wide text-[var(--ink-secondary)]">
          {label}
        </span>
      ) : null}
    </span>
  );
}

export function ThreadSnapSpinner({
  size = "md",
  label,
}: {
  size?: "sm" | "md" | "lg";
  label?: string;
}) {
  const dims =
    size === "sm" ? "h-4 w-6" : size === "lg" ? "h-10 w-16" : "h-6 w-10";
  return (
    <span className="inline-flex items-center gap-2.5" role="status" aria-live="polite">
      <svg
        viewBox="0 0 64 32"
        fill="none"
        className={`${dims} shrink-0 overflow-visible`}
        aria-hidden="true"
      >
        {/* Left Crimson Red Thread */}
        <g className="lp-thread-left">
          <path
            d="M 4 16 Q 15 11 28 16"
            stroke="#DC2626"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M 6 18 Q 16 14 27 16"
            stroke="#991B1B"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>

        {/* Right Crimson Red Thread */}
        <g className="lp-thread-right">
          <path
            d="M 36 16 Q 49 21 60 16"
            stroke="#DC2626"
            strokeWidth="3"
            strokeLinecap="round"
          />
          <path
            d="M 37 16 Q 48 18 58 14"
            stroke="#991B1B"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>

        {/* Snap Fray Sparks */}
        <g className="lp-snap-burst">
          <path
            d="M 32 6 L 32 10 M 32 22 L 32 26 M 27 9 L 29 12 M 37 9 L 35 12 M 27 23 L 29 20 M 37 23 L 35 20"
            stroke="#EF4444"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </g>

        {/* Center Red Tied Knot */}
        <g className="lp-knot-center">
          <circle cx="32" cy="16" r="4" fill="#DC2626" stroke="#7F1D1D" strokeWidth="1.6" />
        </g>
      </svg>
      {label ? (
        <span className="text-xs font-medium tracking-wide text-[var(--ink-secondary)]">
          {label}
        </span>
      ) : null}
    </span>
  );
}

export function BusyButtonContent({
  busy,
  idleLabel,
  busyLabel = "Saving...",
}: {
  busy: boolean;
  idleLabel: ReactNode;
  busyLabel?: string;
}) {
  if (!busy) return <>{idleLabel}</>;
  return (
    <span className="inline-flex items-center gap-2">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      <span>{busyLabel}</span>
    </span>
  );
}
