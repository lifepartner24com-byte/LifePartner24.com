"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  MessageSquare,
  UserCheck,
  Users,
} from "lucide-react";
import type { AdminDashboardMetrics } from "@/lib/contracts";

export function AdminOverviewClient({ metrics }: { metrics: AdminDashboardMetrics }) {
  const actionCards = [
    {
      label: "Pending Approvals",
      value: metrics.pendingProfileApprovals,
      sub: `${metrics.approvedProfiles} approved · ${metrics.rejectedProfiles} rejected`,
      icon: Activity,
      href: "/admin/users?approval=pending",
      highlight: metrics.pendingProfileApprovals > 0,
    },
    {
      label: "Pending Photos",
      value: metrics.pendingPhotoModeration,
      sub: "Review inside each user profile",
      icon: FileCheck2,
      href: "/admin/users?approval=pending",
      highlight: metrics.pendingPhotoModeration > 0,
    },
    {
      label: "Event Enquiries",
      value: metrics.openEventEnquiries,
      sub: "Awaiting follow-up",
      icon: MessageSquare,
      href: "/admin/enquiries",
      highlight: metrics.openEventEnquiries > 0,
    },
    {
      label: "Contact Messages",
      value: metrics.openContactMessages,
      sub: "Support & general enquiries",
      icon: MessageSquare,
      href: "/admin/enquiries",
      highlight: metrics.openContactMessages > 0,
    },
  ];

  const summaryCards = [
    {
      label: "Registered Users",
      value: metrics.totalUsers,
      sub: `${metrics.activeUsers} active accounts`,
      icon: Users,
      href: "/admin/users",
    },
    {
      label: "New Sign-Ups (7d)",
      value: metrics.newRegistrations7d,
      sub: "Recent account registrations",
      icon: UserCheck,
      href: "/admin/users",
    },
    {
      label: "Matrimonial Profiles",
      value: metrics.totalProfiles,
      sub: "Active, pending & archived",
      icon: CheckCircle2,
      href: "/admin/users",
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="flex flex-col justify-between gap-3 border-b border-[var(--border-subtle)] pb-4 sm:flex-row sm:items-center sm:gap-4 sm:pb-5">
        <div>
          <p className="lp-eyebrow">Operations Console</p>
          <h1 className="mt-0.5 !text-2xl sm:mt-1 sm:!text-3xl">Dashboard Overview</h1>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-2.5">
          <Link href="/admin/users?approval=pending" className="lp-btn lp-btn-primary lp-btn-sm !min-h-[38px] justify-center !px-3">
            <span className="truncate">Review Pending</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
          </Link>
          <Link href="/admin/ledger" className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[38px] justify-center !px-3">
            Payment Ledger
          </Link>
        </div>
      </header>

      <section aria-label="Action required" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {actionCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className={`lp-card flex flex-col justify-between p-3.5 transition hover:border-[var(--accent-gold)] sm:p-5 ${
                card.highlight ? "border-[var(--accent-gold)] bg-white" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-1.5 sm:items-center sm:gap-2">
                <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-secondary)] uppercase sm:text-xs">
                  {card.label}
                </p>
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg sm:h-7 sm:w-7 ${
                    card.highlight
                      ? "bg-[var(--accent-pink)]/10 text-[var(--accent-pink)]"
                      : "bg-[var(--bg-surface-subtle)] text-[var(--accent-gold-text)]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 font-display text-2xl font-semibold text-[var(--ink-primary)] tabular-nums sm:mt-3 sm:text-3xl">
                {card.value}
              </p>
              <p className="mt-1 line-clamp-2 text-[11px] text-[var(--ink-muted)] sm:text-xs">{card.sub}</p>
            </Link>
          );
        })}
      </section>

      <section
        aria-label="Platform totals"
        className="lp-card grid divide-y divide-[var(--border-subtle)] sm:grid-cols-3 sm:divide-x sm:divide-y-0"
      >
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className="flex items-center justify-between gap-3 p-4 transition hover:bg-[var(--bg-surface-subtle)]/50"
            >
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                  {card.label}
                </p>
                <p className="mt-1 font-display text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
                  {card.value}
                </p>
                <p className="truncate text-[11px] text-[var(--ink-muted)]">{card.sub}</p>
              </div>
              <Icon className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
            </Link>
          );
        })}
      </section>
    </div>
  );
}
