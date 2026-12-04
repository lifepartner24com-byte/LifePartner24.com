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

export function SkeletonCard({ lines = 3 }: { lines?: number }) {
  return (
    <div
      aria-hidden="true"
      className="animate-pulse rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
    >
      <div className="h-5 w-1/3 rounded bg-[var(--bg-surface-subtle)]" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: lines }).map((_, idx) => (
          <div key={idx} className="h-3.5 w-full rounded bg-[var(--bg-surface-subtle)]" />
        ))}
      </div>
    </div>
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
      <p className="font-display text-xl font-semibold text-[var(--ink-primary)]">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-[var(--ink-secondary)]">{description}</p>
      {actionHref && actionLabel ? (
        <Link
          href={actionHref}
          className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-sm font-semibold text-[var(--bg-surface)] hover:opacity-90"
        >
          {actionLabel}
        </Link>
      ) : null}
    </div>
  );
}

export function AccessDeniedCard({
  title = "Access Restricted",
  message = "Your current staff role does not have permission to open this screen.",
  backHref = "/desk/queue",
}: {
  title?: string;
  message?: string;
  backHref?: string;
}) {
  return (
    <section
      role="alert"
      className="mx-auto max-w-xl rounded-2xl border border-[var(--status-danger)]/40 bg-[var(--bg-surface)] p-8 text-center shadow-[var(--shadow-card)]"
    >
      <ShieldAlert className="mx-auto h-10 w-10 text-[var(--status-danger)]" aria-hidden="true" />
      <h1 className="mt-3 font-display text-2xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-[var(--ink-secondary)]">{message}</p>
      <Link
        href={backHref}
        className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-sm font-semibold text-[var(--bg-surface)]"
      >
        Return to Queue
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
        Restricted desk view — logged in audit trail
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
