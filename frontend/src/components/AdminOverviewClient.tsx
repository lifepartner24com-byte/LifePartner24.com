"use client";

import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  HeartHandshake,
  IndianRupee,
  MessageSquare,
  Phone,
  Users,
} from "lucide-react";
import type { AdminDashboardMetrics } from "@/lib/contracts";
import { formatInrFromPaise, formatIstDateTime } from "@/lib/format";

export function AdminOverviewClient({ metrics }: { metrics: AdminDashboardMetrics }) {
  const totalGender = metrics.bridesCount + metrics.groomsCount;
  const bridesPct = totalGender > 0 ? Math.round((metrics.bridesCount / totalGender) * 100) : 50;
  const groomsPct = totalGender > 0 ? 100 - bridesPct : 50;

  const kpiCards = [
    {
      label: "Pending Verification",
      value: String(metrics.pendingProfileApprovals),
      sub:
        metrics.pendingPhotoModeration > 0
          ? `${metrics.pendingPhotoModeration} photo(s) waiting`
          : "Awaiting call & payment",
      icon: Clock,
      href: "/admin/users?approval=pending",
      accent: metrics.pendingProfileApprovals > 0 ? "alert" : "default",
    },
    {
      label: "Verified & Active",
      value: String(metrics.approvedProfiles),
      sub: `${metrics.bridesCount} Brides · ${metrics.groomsCount} Grooms`,
      icon: CheckCircle2,
      href: "/admin/users?approval=approved",
      accent: "success",
    },
    {
      label: "Total Collected",
      value: formatInrFromPaise(metrics.totalRevenuePaise),
      sub: `${metrics.paidReceiptsCount} verified receipt(s)`,
      icon: IndianRupee,
      href: "/admin/ledger",
      accent: "gold",
    },
    {
      label: "Mutual Matches",
      value: String(metrics.mutualMatchesCount),
      sub: `${metrics.upcomingMeetingsCount} meeting(s) scheduled`,
      icon: HeartHandshake,
      href: "/admin/meetings",
      accent: "default",
    },
  ] as const;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header */}
      <header className="flex flex-col justify-between gap-3 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-end sm:pb-5">
        <div>
          <p className="lp-eyebrow">Operations Console</p>
          <h1 className="mt-0.5 !text-2xl sm:mt-1 sm:!text-3xl">Dashboard Overview</h1>
          <p className="mt-1 text-xs text-[var(--ink-secondary)] sm:text-sm">
            Monitor new biodata submissions, call &amp; verify users, record payments, and track
            matches.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-2.5">
          <Link
            href="/admin/users"
            className="lp-btn lp-btn-primary lp-btn-sm !min-h-[38px] justify-center !px-3.5"
          >
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Users &amp; Profiles</span>
          </Link>
          <Link
            href="/admin/ledger"
            className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[38px] justify-center !px-3.5"
          >
            <IndianRupee className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Ledger</span>
          </Link>
        </div>
      </header>

      {/* Top 4 KPI Cards */}
      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const iconStyle =
            card.accent === "alert"
              ? "bg-[var(--accent-pink)]/12 text-[var(--accent-pink)]"
              : card.accent === "success"
                ? "bg-[#eaf5ee] text-[#2E7D4F]"
                : card.accent === "gold"
                  ? "bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]"
                  : "bg-[var(--bg-surface-subtle)] text-[var(--accent-gold-text)]";

          return (
            <Link
              key={card.label}
              href={card.href}
              className={`lp-card group flex flex-col justify-between p-4 transition hover:-translate-y-0.5 hover:border-[var(--accent-gold)] hover:shadow-md sm:p-5 ${
                card.accent === "alert" ? "border-[var(--accent-gold)] bg-white" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-secondary)] uppercase">
                  {card.label}
                </p>
                <span
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconStyle}`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 font-display text-2xl font-semibold text-[var(--ink-primary)] tabular-nums sm:text-3xl">
                {card.value}
              </p>
              <p className="mt-1 truncate text-[11px] text-[var(--ink-muted)] sm:text-xs">
                {card.sub}
              </p>
            </Link>
          );
        })}
      </section>

      {/* Main 2-Column Command Center */}
      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr] lg:items-start">
        {/* Left: Actionable Pending Verification List */}
        <section className="lp-card overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-4">
            <div>
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                Pending Verification
              </h2>
              <p className="text-[11px] text-[var(--ink-muted)]">
                Users who submitted Biodata and are waiting for your call &amp; activation
              </p>
            </div>
            <Link
              href="/admin/users?approval=pending"
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--accent-gold-text)] hover:underline"
            >
              <span>View All</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {metrics.pendingVerificationList.length === 0 ? (
            <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#eaf5ee] text-[#2E7D4F]">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="mt-3 text-sm font-semibold text-[var(--ink-primary)]">
                All caught up!
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                No users are currently waiting for verification.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {metrics.pendingVerificationList.map((u) => (
                <div
                  key={u.accountId}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 text-xs transition hover:bg-[var(--bg-surface-subtle)]/35"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/users/${encodeURIComponent(u.accountId)}`}
                        className="font-semibold text-[var(--ink-primary)] hover:underline"
                      >
                        {u.subjectName}
                      </Link>
                      <span className="font-mono text-[11px] font-medium text-[var(--accent-gold-text)]">
                        {u.refCode}
                      </span>
                      <span className="rounded-md bg-[var(--bg-surface-subtle)] px-1.5 py-0.5 text-[10px] font-medium capitalize text-[var(--ink-secondary)]">
                        {u.gender === "female" ? "Bride" : u.gender === "male" ? "Groom" : "—"}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--ink-muted)]">
                      {u.phone !== "Not set" ? (
                        <a
                          href={`tel:${u.phone}`}
                          className="inline-flex items-center gap-1 font-medium text-[var(--ink-primary)] hover:underline"
                        >
                          <Phone className="h-3 w-3 text-[var(--accent-gold-text)]" aria-hidden="true" />
                          <span>{u.phone}</span>
                        </a>
                      ) : (
                        <span>No mobile</span>
                      )}
                      <span>Submitted {formatIstDateTime(u.createdAt)}</span>
                    </div>
                  </div>

                  <Link
                    href={`/admin/users/${encodeURIComponent(u.accountId)}`}
                    className="lp-btn lp-btn-primary lp-btn-sm !min-h-[32px] shrink-0 !px-3 !text-[11px]"
                  >
                    <span>Verify</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Column: Recent Payments + Community Snapshot */}
        <div className="space-y-5">
          {/* Recent Ledger Receipts */}
          <section className="lp-card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
              <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                Recent Payments
              </h2>
              <Link
                href="/admin/ledger"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-gold-text)] hover:underline"
              >
                <span>Ledger</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {metrics.recentPayments.length === 0 ? (
              <p className="p-5 text-xs text-[var(--ink-muted)]">
                No verified payments recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-subtle)]">
                {metrics.recentPayments.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-3 px-5 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      {p.accountId ? (
                        <Link
                          href={`/admin/users/${encodeURIComponent(p.accountId)}`}
                          className="block truncate font-semibold text-[var(--ink-primary)] hover:underline"
                        >
                          {p.subjectName}
                        </Link>
                      ) : (
                        <p className="truncate font-semibold text-[var(--ink-primary)]">
                          {p.subjectName}
                        </p>
                      )}
                      <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                        {p.mode.toUpperCase()} · {p.receivedOn}
                      </p>
                    </div>
                    <span className="shrink-0 font-semibold text-[#2E7D4F] tabular-nums">
                      {formatInrFromPaise(p.amountPaise)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Platform & Community Snapshot */}
          <section className="lp-card space-y-4 p-5">
            <h2 className="font-display text-lg font-semibold text-[var(--ink-primary)]">
              Platform Snapshot
            </h2>

            {/* Bride / Groom Ratio */}
            <div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--ink-secondary)]">
                  Brides ({metrics.bridesCount})
                </span>
                <span className="font-medium text-[var(--ink-secondary)]">
                  Grooms ({metrics.groomsCount})
                </span>
              </div>
              <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-[var(--bg-surface-subtle)]">
                <div
                  className="bg-[var(--accent-pink)] transition-all"
                  style={{ width: `${bridesPct}%` }}
                />
                <div
                  className="bg-[var(--accent-gold)] transition-all"
                  style={{ width: `${groomsPct}%` }}
                />
              </div>
            </div>

            {/* Compact stats rows */}
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <Link
                href="/admin/users"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 transition hover:border-[var(--accent-gold)]"
              >
                <p className="text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                  Total Accounts
                </p>
                <p className="mt-1 font-display text-xl font-semibold text-[var(--ink-primary)] tabular-nums">
                  {metrics.totalUsers}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  +{metrics.newRegistrations7d} last 7 days
                </p>
              </Link>

              <Link
                href="/admin/meetings"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 transition hover:border-[var(--accent-gold)]"
              >
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                    Meetings
                  </p>
                  <Calendar className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
                </div>
                <p className="mt-1 font-display text-xl font-semibold text-[var(--ink-primary)] tabular-nums">
                  {metrics.upcomingMeetingsCount}
                </p>
                <p className="text-[11px] text-[var(--ink-muted)]">Scheduled</p>
              </Link>
            </div>

            {(metrics.openEventEnquiries > 0 || metrics.openContactMessages > 0) ? (
              <Link
                href="/admin/enquiries"
                className="flex items-center justify-between rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--accent-gold-soft)]/40 px-3.5 py-2.5 text-xs transition hover:bg-[var(--accent-gold-soft)]/70"
              >
                <span className="inline-flex items-center gap-2 font-semibold text-[var(--ink-primary)]">
                  <MessageSquare className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
                  <span>
                    {metrics.openEventEnquiries + metrics.openContactMessages} open enquiry / message(s)
                  </span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
              </Link>
            ) : null}
          </section>
        </div>
      </div>
    </div>
  );
}
