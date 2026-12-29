"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Handshake,
  Inbox,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { apiRequest } from "@/lib/format";
import { useSidebarCollapsed } from "@/lib/useSidebarCollapsed";
import { useAppShell } from "./AppProviders";
import { WeddingRingsSpinner } from "./UiPrimitives";

const ADMIN_NAV_GROUPS: ReadonlyArray<{
  group: string;
  items: ReadonlyArray<{ href: string; label: string; icon: LucideIcon; exact: boolean }>;
}> = [
  {
    group: "Core",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/admin/users", label: "Users & Profiles", icon: Users, exact: false },
    ],
  },
  {
    group: "Operations",
    items: [
      { href: "/admin/introductions", label: "Match Requests", icon: Handshake, exact: false },
      { href: "/admin/meetings", label: "Meetings", icon: Calendar, exact: false },
      { href: "/admin/enquiries", label: "Enquiries", icon: Inbox, exact: false },
      { href: "/admin/ledger", label: "Ledger", icon: IndianRupee, exact: false },
    ],
  },
  {
    group: "System",
    items: [{ href: "/admin/settings", label: "Settings", icon: Settings, exact: false }],
  },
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
  const [collapsed, toggleCollapsed] = useSidebarCollapsed("lp24:admin-sidebar-collapsed");
  const [pendingNav, setPendingNav] = useState<{ href: string; from: string } | null>(null);
  const pendingHref = pendingNav && pendingNav.from === pathname ? pendingNav.href : null;

  const handleLogout = async () => {
    try {
      await apiRequest("/api/admin/auth/logout", { method: "POST", csrfToken });
      router.push("/admin/login");
      router.refresh();
    } catch {
      pushToast("Unable to sign out of administrator session.", "error");
    }
  };

  const isActive = (href: string, exact: boolean) =>
    pendingHref
      ? pendingHref === href
      : exact
        ? pathname === href
        : pathname === href || pathname.startsWith(`${href}/`);

  const activeLabel =
    ADMIN_NAV_GROUPS.flatMap((g) => g.items).find((item) => isActive(item.href, item.exact))
      ?.label ?? "Admin Console";

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] lg:flex">
      {/* Desktop Sidebar */}
      <aside
        className={`group/sidebar hidden transition-all duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:flex-col lg:border-r lg:border-[#2e2c36] lg:bg-[#1e1d24] lg:text-white ${
          collapsed ? "lg:w-[74px]" : "lg:w-64"
        }`}
      >
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="group/tab absolute top-1/2 left-[calc(100%-1px)] z-40 flex h-[88px] w-[22px] -translate-x-2 -translate-y-1/2 cursor-pointer items-center justify-start opacity-0 transition-all duration-200 group-hover/sidebar:translate-x-0 group-hover/sidebar:opacity-100 focus-visible:translate-x-0 focus-visible:opacity-100"
        >
          <svg
            viewBox="0 0 22 88"
            className="pointer-events-none absolute inset-0 h-full w-full drop-shadow-[2px_0_6px_rgba(0,0,0,0.22)]"
            aria-hidden="true"
          >
            <path
              d="M 0 0 C 0 18, 20 24, 20 44 C 20 64, 0 70, 0 88 Z"
              className="fill-[#1e1d24] transition-colors duration-150 group-hover/tab:fill-[#26252f]"
            />
            <path
              d="M 0.5 0 C 0.5 18, 20.5 24, 20.5 44 C 20.5 64, 0.5 70, 0.5 88"
              fill="none"
              strokeWidth="1"
              className="stroke-[#2e2c36] transition-colors duration-150 group-hover/tab:stroke-[#ded1a3]/60"
            />
          </svg>
          <span className="relative z-10 ml-0.5 text-[#ded1a3] transition-transform duration-150 group-hover/tab:scale-110 group-hover/tab:text-white">
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </span>
        </button>
        <div
          className={`flex h-16 items-center border-b border-white/10 ${
            collapsed ? "justify-center px-2" : "gap-3 px-5"
          }`}
        >
          <Link href="/admin" className="flex items-center gap-2.5" title="Lifepartner24 Admin">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo.jpg"
              alt="Lifepartner24"
              className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain p-0.5"
            />
            {!collapsed ? (
              <div className="leading-tight">
                <span className="block font-display text-base font-semibold text-white">
                  Lifepartner24
                </span>
                <span className="block text-[10px] font-semibold tracking-[0.2em] text-[#ded1a3] uppercase">
                  Admin Console
                </span>
              </div>
            ) : null}
          </Link>
        </div>

        <nav
          aria-label="Admin navigation"
          className={`flex-1 space-y-5 overflow-y-auto py-5 ${collapsed ? "px-2.5" : "px-3.5"}`}
        >
          {ADMIN_NAV_GROUPS.map((section, sectionIdx) => (
            <div key={section.group}>
              {collapsed ? (
                sectionIdx > 0 ? (
                  <div className="mx-auto mb-3 h-px w-8 bg-white/15" aria-hidden="true" />
                ) : null
              ) : (
                <p className="px-3 text-[10px] font-semibold tracking-[0.18em] text-white/45 uppercase">
                  {section.group}
                </p>
              )}
              <ul className={`${collapsed ? "space-y-1.5" : "mt-2 space-y-1"}`}>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href, item.exact);
                  const isPending = pendingHref === item.href;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        title={collapsed ? item.label : undefined}
                        onClick={() => {
                          if (item.href !== pathname) {
                            setPendingNav({ href: item.href, from: pathname });
                          }
                        }}
                        className={`flex items-center rounded-xl py-2 text-sm font-medium transition ${
                          collapsed ? "justify-center px-2" : "justify-between gap-3 px-3"
                        } ${
                          active
                            ? "bg-white/12 text-white shadow-xs ring-1 ring-[#ded1a3]/35"
                            : "text-white/70 hover:bg-white/6 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? "text-[#ded1a3]" : "text-white/50"
                            }`}
                            aria-hidden="true"
                          />
                          {!collapsed ? <span>{item.label}</span> : null}
                        </span>
                        {!collapsed && isPending ? <WeddingRingsSpinner size="sm" /> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className={`border-t border-white/10 ${collapsed ? "p-3" : "p-4"}`}>
          <div
            title={collapsed ? `${adminName} (${adminEmail})` : undefined}
            className={`flex items-center rounded-xl bg-white/5 py-2.5 ${
              collapsed ? "justify-center px-2" : "gap-2.5 px-3"
            }`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#ded1a3]/15 text-[#ded1a3]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            {!collapsed ? (
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">{adminName}</p>
                <p className="truncate text-[11px] text-white/55">{adminEmail}</p>
              </div>
            ) : null}
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div
        className={`flex min-h-screen flex-1 flex-col transition-all duration-200 ${
          collapsed ? "lg:pl-[74px]" : "lg:pl-64"
        }`}
      >
        <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-3.5 sm:h-16 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-label={drawerOpen ? "Close admin navigation" : "Open admin navigation"}
                aria-expanded={drawerOpen}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] lg:hidden"
              >
                {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
              <div className="min-w-0">
                <p className="whitespace-nowrap text-[10px] font-semibold tracking-[0.14em] leading-none text-[var(--accent-gold-text)] uppercase lg:hidden">
                  Admin Console
                </p>
                <p className="mt-0.5 truncate font-display text-base leading-tight font-semibold text-[var(--ink-primary)] sm:text-lg">
                  {activeLabel}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/"
                className="lp-btn lp-btn-quiet lp-btn-sm hidden sm:inline-flex"
              >
                View Public Site
              </Link>
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[36px] inline-flex items-center gap-1.5 !px-3 !text-xs"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </div>
          </div>

          {drawerOpen ? (
            <nav
              aria-label="Mobile admin navigation"
              className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-4 lg:hidden"
            >
              <div className="space-y-4">
                {ADMIN_NAV_GROUPS.map((section) => (
                  <div key={section.group}>
                    <p className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[var(--ink-muted)] uppercase">
                      {section.group}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {section.items.map((item) => {
                        const Icon = item.icon;
                        const active = isActive(item.href, item.exact);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setDrawerOpen(false)}
                            className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                              active
                                ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]"
                                : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]"
                            }`}
                          >
                            <Icon
                              className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold-text)]"
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.label}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                <span className="truncate text-xs text-[var(--ink-muted)]">{adminEmail}</span>
                <Link
                  href="/"
                  onClick={() => setDrawerOpen(false)}
                  className="lp-btn lp-btn-quiet lp-btn-sm shrink-0"
                >
                  Public Site
                </Link>
              </div>
            </nav>
          ) : null}
        </header>

        <main className="relative mx-auto w-full max-w-7xl flex-1 px-3.5 py-4 sm:px-6 sm:py-7 lg:px-8">
          {pendingHref ? (
            <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-[#faf9f1]/55 backdrop-blur-[2px] lg:pl-64">
              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-6 py-4 shadow-[var(--shadow-elevated)]">
                <WeddingRingsSpinner size="lg" />
                <p className="text-xs font-medium tracking-wide text-[var(--ink-secondary)]">
                  Opening page...
                </p>
              </div>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
