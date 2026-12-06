"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Activity,
  BarChart3,
  Calendar,
  FileCheck2,
  Handshake,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Settings,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/format";
import { useAppShell } from "./AppProviders";

const ADMIN_NAV = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/users", label: "Users & Profiles", icon: Users, exact: false },
  { href: "/admin/queue", label: "Case Queue", icon: Activity, exact: false },
  { href: "/admin/review", label: "Moderation", icon: FileCheck2, exact: false },
  { href: "/admin/enquiries", label: "Enquiries", icon: MessageSquare, exact: false },
  { href: "/admin/introductions", label: "Introductions", icon: Handshake, exact: false },
  { href: "/admin/meetings", label: "Meetings", icon: Calendar, exact: false },
  { href: "/admin/ledger", label: "Ledger", icon: IndianRupee, exact: false },
  { href: "/admin/reports", label: "Reports & Logs", icon: BarChart3, exact: false },
  { href: "/admin/settings", label: "Settings", icon: Settings, exact: false },
] as const;

export function AdminShell({
  adminName,
  adminEmail,
  csrfToken,
  children,
}: {
  adminName: string;
  adminEmail: string;
  csrfToken: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { pushToast } = useAppShell();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await apiRequest("/api/admin/auth/logout", { method: "POST", csrfToken });
      router.push("/admin/login");
      router.refresh();
    } catch {
      pushToast("Unable to sign out of administrator session.", "error");
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F6ED] text-[#303039]">
      <header className="sticky top-0 z-30 border-b border-[#E6E1D3] bg-[#F7F6ED]/95 backdrop-blur">
        <div className="lp-container flex h-16 items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link href="/admin" className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo.jpg"
                alt="Lifepartner24"
                className="h-9 w-auto rounded-md bg-white object-contain"
              />
              <div className="leading-tight">
                <span className="block font-display text-lg font-semibold text-[#303039]">
                  Lifepartner24
                </span>
                <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-[#8E7735]">
                  Admin Console
                </span>
              </div>
            </Link>

            <span className="hidden items-center gap-1.5 rounded-full border border-[#DED1A3] bg-[#F1EFE4] px-3 py-1 text-xs font-medium text-[#303039] sm:inline-flex">
              <ShieldCheck className="h-3.5 w-3.5 text-[#C6B16D]" aria-hidden="true" />
              <span>{adminName}</span>
            </span>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            <span className="text-xs text-[#69686A]">{adminEmail}</span>
            <Link href="/" className="lp-btn-quiet px-3.5 py-1.5 text-xs">
              View Public Site
            </Link>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="lp-btn-quiet inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((v) => !v)}
            aria-label={drawerOpen ? "Close admin navigation" : "Open admin navigation"}
            aria-expanded={drawerOpen}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[#E6E1D3] bg-[#FAF9F1] text-[#303039] md:hidden"
          >
            {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        <nav
          aria-label="Admin navigation"
          className="hidden border-t border-[#E6E1D3] bg-[#FAF9F1] md:block"
        >
          <div className="lp-container flex items-center gap-1 overflow-x-auto py-2">
            {ADMIN_NAV.map((item) => {
              const Icon = item.icon;
              const active = item.exact
                ? pathname === item.href
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                    active
                      ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                      : "border-transparent text-[#69686A] hover:bg-[#F1EFE4]/70 hover:text-[#303039]"
                  }`}
                >
                  <Icon
                    className={`h-3.5 w-3.5 ${active ? "text-[#8E7735]" : "text-[#69686A]"}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>

        {drawerOpen ? (
          <nav
            aria-label="Mobile admin navigation"
            className="border-t border-[#E6E1D3] bg-[#FAF9F1] px-4 py-3 md:hidden"
          >
            <div className="grid grid-cols-2 gap-2">
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                const active = item.exact
                  ? pathname === item.href
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
                      active
                        ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                        : "border-[#E6E1D3] bg-[#FFFFFF] text-[#69686A]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 text-[#C6B16D]" aria-hidden="true" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#E6E1D3] pt-3">
              <Link
                href="/"
                onClick={() => setDrawerOpen(false)}
                className="lp-btn-quiet px-3 py-1.5 text-xs"
              >
                Public Site
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="lp-btn-quiet px-3 py-1.5 text-xs"
              >
                Logout
              </button>
            </div>
          </nav>
        ) : null}
      </header>

      <main className="lp-container py-8">{children}</main>
    </div>
  );
}
