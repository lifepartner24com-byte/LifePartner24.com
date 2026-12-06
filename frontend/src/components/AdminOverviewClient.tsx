"use client";

import Link from "next/link";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  IndianRupee,
  MessageSquare,
  ShieldAlert,
  UserCheck,
  Users,
} from "lucide-react";
import type { AdminDashboardMetrics } from "@/lib/contracts";

export function AdminOverviewClient({ metrics }: { metrics: AdminDashboardMetrics }) {
  const cards = [
    {
      label: "Total Registered Users",
      value: metrics.totalUsers,
      sub: `${metrics.activeUsers} active accounts`,
      icon: Users,
      href: "/admin/users",
    },
    {
      label: "New Registrations (7d)",
      value: metrics.newRegistrations7d,
      sub: "Recent account sign-ups",
      icon: UserCheck,
      href: "/admin/users",
    },
    {
      label: "Pending Approvals",
      value: metrics.pendingProfileApprovals,
      sub: `${metrics.approvedProfiles} approved · ${metrics.rejectedProfiles} rejected`,
      icon: Activity,
      href: "/admin/users?approval=pending",
      highlight: metrics.pendingProfileApprovals > 0,
    },
    {
      label: "Photo Moderation Queue",
      value: metrics.pendingPhotoModeration,
      sub: "Pending photos to approve/reject",
      icon: FileCheck2,
      href: "/admin/review",
      highlight: metrics.pendingPhotoModeration > 0,
    },
    {
      label: "Open Event Enquiries",
      value: metrics.openEventEnquiries,
      sub: "Awaiting follow-up",
      icon: MessageSquare,
      href: "/admin/enquiries",
      highlight: metrics.openEventEnquiries > 0,
    },
    {
      label: "Open Contact Messages",
      value: metrics.openContactMessages,
      sub: "Support & general enquiries",
      icon: MessageSquare,
      href: "/admin/enquiries",
      highlight: metrics.openContactMessages > 0,
    },
    {
      label: "Total Matrimonial Profiles",
      value: metrics.totalProfiles,
      sub: "Active + pending + archived",
      icon: CheckCircle2,
      href: "/admin/queue",
    },
    {
      label: "Privacy Requests",
      value: metrics.pendingPrivacyRequests,
      sub: "DPDP export & deletion requests",
      icon: ShieldAlert,
      href: "/admin/reports",
      highlight: metrics.pendingPrivacyRequests > 0,
    },
  ];

  const shortcuts = [
    {
      title: "Review Users & Profiles",
      desc: "Search members, approve or reject profiles, edit permitted fields, or suspend accounts.",
      href: "/admin/users",
      icon: Users,
    },
    {
      title: "Verification Case Queue",
      desc: "Log verification calls, collect Stage 1 declarations, and advance workflow states.",
      href: "/admin/queue",
      icon: Activity,
    },
    {
      title: "Off-Site Payment Ledger",
      desc: "Record, verify, and audit UPI UTR, bank transfers, and cash membership receipts.",
      href: "/admin/ledger",
      icon: IndianRupee,
    },
    {
      title: "Reports, Privacy & Audit Logs",
      desc: "Inspect hash-chained activity logs, handle privacy exports, and run retention purges.",
      href: "/admin/reports",
      icon: ShieldAlert,
    },
  ];

  return (
    <div className="space-y-8">
      <header className="lp-card flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8">
        <div>
          <p className="lp-eyebrow">Administrator Overview</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-[#303039]">
            Lifepartner24 Operations Console
          </h1>
          <p className="mt-1 text-sm text-[#69686A]">
            Single-administrator portal for member approvals, verification calls, moderation,
            off-site fee ledger, and site configuration.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/admin/users?approval=pending" className="lp-btn-primary px-5 py-2.5 text-sm">
            <span>Review Pending Profiles</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
          <Link href="/admin/queue" className="lp-btn-quiet px-4 py-2.5 text-sm">
            Open Case Queue
          </Link>
        </div>
      </header>

      <section aria-label="Platform metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              href={card.href}
              className={`lp-card block p-5 transition hover:border-[#C6B16D] ${
                card.highlight ? "border-[#C6B16D]" : ""
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium uppercase tracking-wider text-[#69686A]">
                  {card.label}
                </p>
                <Icon className="h-4 w-4 shrink-0 text-[#C6B16D]" aria-hidden="true" />
              </div>
              <p className="mt-2 font-display text-3xl font-semibold text-[#303039]">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-[#69686A]">{card.sub}</p>
            </Link>
          );
        })}
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        {shortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.title}
              href={item.href}
              className="lp-card flex items-start justify-between gap-4 p-6 transition hover:border-[#C6B16D]"
            >
              <div>
                <h2 className="font-display text-xl font-semibold text-[#303039]">{item.title}</h2>
                <p className="mt-1 text-sm text-[#69686A]">{item.desc}</p>
              </div>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#DED1A3] bg-[#F1EFE4] text-[#8E7735]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
