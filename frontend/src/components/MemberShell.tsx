"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  HeartHandshake,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Settings,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { apiRequest } from "@/lib/format";
import { useSidebarCollapsed } from "@/lib/useSidebarCollapsed";
import { ThreadSnapSpinner, WeddingRingsSpinner } from "./UiPrimitives";

export function MemberShell({
  csrfToken,
  unreadNotifications = 0,
  requiresStage1 = false,
  children,
}: {
  csrfToken: string;
  unreadNotifications?: number;
  requiresStage1?: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, toggleCollapsed] = useSidebarCollapsed("lp24:member-sidebar-collapsed");
  const [loggingOut, setLoggingOut] = useState(false);
  const [pendingNav, setPendingNav] = useState<{ href: string; from: string } | null>(null);
  const pendingHref = pendingNav && pendingNav.from === pathname ? pendingNav.href : null;

  const logout = async () => {
    setLoggingOut(true);
    try {
      await apiRequest("/api/auth/logout", {
        method: "POST",
        csrfToken,
      });
    } catch {
      // Session already expired or signed out
    } finally {
      router.replace("/login");
    }
  };

  const navGroups: ReadonlyArray<{
    group: string;
    items: ReadonlyArray<{ href: string; label: string; icon: LucideIcon; badge?: number }>;
  }> = [
      {
        group: "Matrimony",
        items: [
          { href: "/account", label: "Overview", icon: LayoutDashboard },
          { href: "/account/profiles/new", label: "Biodata", icon: UserRound },
          { href: "/account/suggestions", label: "Find Matches", icon: HeartHandshake },
          {
            href: "/account/notifications",
            label: "Notices",
            icon: Bell,
            badge: unreadNotifications > 0 ? unreadNotifications : undefined,
          },
        ],
      },
      {
        group: "Account",
        items: [{ href: "/account/settings", label: "Settings", icon: Settings }],
      },
    ];

  const isActive = (href: string) =>
    pendingHref
      ? pendingHref === href
      : pathname === href || (href !== "/account" && pathname.startsWith(href));

  const activeLabel =
    navGroups.flatMap((g) => g.items).find((item) => isActive(item.href))?.label ??
    "Member Account";

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--ink-primary)] lg:flex">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[var(--ink-primary)] focus:px-4 focus:py-2 focus:text-[var(--white)]"
      >
        Skip to content
      </a>

      {/* Desktop Sidebar */}
      <aside
        className={`group/sidebar hidden transition-all duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:flex-col lg:border-r lg:border-[#2e2c36] lg:bg-[#19181f] lg:text-white ${
          collapsed ? "lg:w-[74px]" : "lg:w-64"
        }`}
      >
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
          <Image
            src="/images/member-sidebar-bg.jpg"
            alt=""
            fill
            priority
            sizes="256px"
            className="object-cover object-right"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#19181f]/90 via-[#19181f]/75 via-55% to-transparent" />
        </div>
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
              className="fill-[#19181f] transition-colors duration-150 group-hover/tab:fill-[#24232d]"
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
          className={`relative z-10 flex h-16 items-center border-b border-white/10 ${
            collapsed ? "justify-center px-2" : "px-5"
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Image
              src="/brand/logo.jpg"
              alt="Lifepartner24 Matrimony logo"
              width={400}
              height={400}
              unoptimized
              className="h-9 w-9 shrink-0 rounded-xl bg-white/15 object-contain p-1 ring-1 ring-[#ded1a3]/40 backdrop-blur-xs"
            />
            {!collapsed ? (
              <span className="leading-tight">
                <span className="block font-display text-base font-semibold tracking-tight text-white">
                  Lifepartner24
                </span>
                <span className="block text-[10px] font-semibold tracking-[0.2em] text-[#ded1a3] uppercase">
                  Member Portal
                </span>
              </span>
            ) : null}
          </div>
        </div>

        <nav
          aria-label="Member portal navigation"
          className={`relative z-10 flex-1 space-y-5 overflow-y-auto py-5 ${
            collapsed ? "px-2.5" : "px-3.5"
          }`}
        >
          {navGroups.map((section, sectionIdx) => (
            <div key={section.group}>
              {collapsed ? (
                sectionIdx > 0 ? (
                  <div className="mx-auto mb-3 h-px w-8 bg-white/15" aria-hidden="true" />
                ) : null
              ) : (
                <p className="px-3 text-[10px] font-semibold tracking-[0.18em] text-white/55 uppercase">
                  {section.group}
                </p>
              )}
              <ul className={`${collapsed ? "space-y-1.5" : "mt-2 space-y-1"}`}>
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  const isPending = pendingHref === item.href;
                  const locked =
                    requiresStage1 &&
                    item.href !== "/account/profiles/new" &&
                    item.href !== "/account/notifications";
                  if (locked) {
                    return (
                      <li key={item.href}>
                        <div
                          aria-disabled="true"
                          title={`${item.label} (Locked until verified)`}
                          className={`flex cursor-not-allowed items-center rounded-xl py-2 text-sm font-medium text-white/40 ${
                            collapsed ? "justify-center px-2" : "justify-between gap-3 px-3"
                          }`}
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="h-4 w-4 shrink-0 text-white/30" aria-hidden="true" />
                            {!collapsed ? <span>{item.label}</span> : null}
                          </span>
                          {!collapsed ? (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-white/35" aria-hidden="true" />
                          ) : null}
                        </div>
                      </li>
                    );
                  }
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
                        className={`relative flex items-center rounded-xl py-2 text-sm font-medium transition ${
                          collapsed ? "justify-center px-2" : "justify-between gap-3 px-3"
                        } ${
                          active
                            ? "bg-white/15 text-white ring-1 ring-[#ded1a3]/45 backdrop-blur-xs"
                            : "text-white/80 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? "text-[#ded1a3]" : "text-white/60"
                            }`}
                            aria-hidden="true"
                          />
                          {!collapsed ? <span>{item.label}</span> : null}
                        </span>
                        {!collapsed ? (
                          isPending ? (
                            <WeddingRingsSpinner size="sm" />
                          ) : item.badge ? (
                            <span className="rounded-full bg-[var(--accent-pink)] px-2 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                              {item.badge}
                            </span>
                          ) : null
                        ) : item.badge ? (
                          <span
                            className="absolute top-1.5 right-2 h-2 w-2 rounded-full bg-[var(--accent-pink)]"
                            aria-label={`${item.badge} unread`}
                          />
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {!requiresStage1 ? (
          <div className={`relative z-10 border-t border-white/10 ${collapsed ? "p-3" : "p-4"}`}>
            <Link
              href="/"
              title={collapsed ? "Public Website" : undefined}
              className={`inline-flex min-h-[38px] w-full items-center rounded-xl border border-white/25 bg-[#19181f]/65 py-2 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition hover:bg-white/20 ${
                collapsed ? "justify-center px-2" : "gap-2 px-3"
              }`}
            >
              <Home className="h-3.5 w-3.5 shrink-0 text-[#ded1a3]" aria-hidden="true" />
              {!collapsed ? <span>Public Website</span> : null}
            </Link>
          </div>
        ) : !collapsed ? (
          <div className="relative z-10 border-t border-white/10 p-4 text-[11px] leading-relaxed text-white/75">
            Submit your Biodata &amp; await Admin verification to unlock the rest of the website.
          </div>
        ) : (
          <div
            title="Submit your Biodata & await Admin verification to unlock the rest of the website."
            className="relative z-10 flex justify-center border-t border-white/10 p-3 text-white/50"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div
        className={`relative flex min-h-screen flex-1 flex-col bg-[#faf9f1] bg-[url('/images/member-portal-bg.jpg')] bg-[length:100%_100%] bg-fixed bg-center transition-all duration-200 ${
          collapsed ? "lg:pl-[74px]" : "lg:pl-64"
        }`}
      >
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 bg-[#faf9f1]/55 transition-all duration-200 ${
            collapsed ? "lg:left-[74px]" : "lg:left-64"
          }`}
        />
        <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/85 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-label={drawerOpen ? "Close member navigation" : "Open member navigation"}
                aria-expanded={drawerOpen}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] lg:hidden"
              >
                {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
              <div className="min-w-0">
                <p className="whitespace-nowrap text-[10px] font-semibold tracking-[0.14em] leading-none text-[var(--accent-gold-text)] uppercase lg:hidden">
                  Member Portal
                </p>
                <p className="mt-1 truncate font-display text-base leading-tight font-semibold text-[var(--ink-primary)] sm:text-lg">
                  {activeLabel}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {!requiresStage1 ? (
                <Link href="/" className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[36px] !px-3 !text-xs sm:hidden">
                  Home
                </Link>
              ) : null}
              <button
                type="button"
                disabled={loggingOut}
                onClick={() => void logout()}
                className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[36px] !px-3 !text-xs"
              >
                {loggingOut ? (
                  <>
                    <ThreadSnapSpinner size="sm" />
                    <span>Signing out...</span>
                  </>
                ) : (
                  <>
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Logout</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {drawerOpen ? (
            <nav
              aria-label="Mobile member navigation"
              className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-4 lg:hidden"
            >
              <div className="space-y-4">
                {navGroups.map((section) => (
                  <div key={section.group}>
                    <p className="mb-1.5 text-[10px] font-semibold tracking-[0.18em] text-[var(--ink-muted)] uppercase">
                      {section.group}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {section.items.map((item) => {
                        const Icon = item.icon;
                        const active = isActive(item.href);
                        const locked =
                          requiresStage1 &&
                          item.href !== "/account/profiles/new" &&
                          item.href !== "/account/notifications";
                        if (locked) {
                          return (
                            <div
                              key={item.href}
                              aria-disabled="true"
                              className="flex cursor-not-allowed items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/60 px-3 py-2 text-xs font-medium text-[var(--ink-muted)] opacity-60"
                            >
                              <span className="flex items-center gap-2 truncate">
                                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">{item.label}</span>
                              </span>
                              <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            </div>
                          );
                        }
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => {
                              setDrawerOpen(false);
                              if (item.href !== pathname) {
                                setPendingNav({ href: item.href, from: pathname });
                              }
                            }}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${active
                              ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]"
                              : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)]"
                              }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <Icon
                                className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold-text)]"
                                aria-hidden="true"
                              />
                              <span className="truncate">{item.label}</span>
                            </span>
                            {item.badge ? (
                              <span className="rounded-full bg-[var(--accent-pink)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                {item.badge}
                              </span>
                            ) : null}
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </nav>
          ) : null}
        </header>

        <main id="main-content" className="relative z-10 mx-auto w-full max-w-6xl flex-1 px-3.5 py-4 sm:px-6 sm:py-7 lg:px-8">
          {pendingHref || loggingOut ? (
            <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-[#faf9f1]/55 backdrop-blur-[2px] lg:left-64">
              <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-6 py-4 shadow-[var(--shadow-elevated)]">
                {loggingOut ? (
                  <>
                    <ThreadSnapSpinner size="lg" />
                    <p className="text-xs font-medium tracking-wide text-[var(--ink-secondary)]">
                      Signing out...
                    </p>
                  </>
                ) : (
                  <>
                    <WeddingRingsSpinner size="lg" />
                    <p className="text-xs font-medium tracking-wide text-[var(--ink-secondary)]">
                      Opening page...
                    </p>
                  </>
                )}
              </div>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
