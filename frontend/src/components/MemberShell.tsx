"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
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
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:overflow-hidden lg:border-r lg:border-[#2e2c36] lg:bg-[#19181f] lg:text-white">
        <Image
          src="/images/member-sidebar-bg.jpg"
          alt=""
          fill
          priority
          sizes="256px"
          className="pointer-events-none object-cover object-right"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#19181f]/90 via-[#19181f]/75 via-55% to-transparent"
        />
        <div className="relative z-10 flex h-16 items-center border-b border-white/10 px-5">
          <div className="flex items-center gap-2.5">
            <Image
              src="/brand/logo.jpg"
              alt="Lifepartner24 Matrimony logo"
              width={400}
              height={400}
              unoptimized
              className="h-9 w-9 rounded-xl bg-white/15 object-contain p-1 ring-1 ring-[#ded1a3]/40 backdrop-blur-xs"
            />
            <span className="leading-tight">
              <span className="block font-display text-base font-semibold tracking-tight text-white">
                Lifepartner24
              </span>
              <span className="block text-[10px] font-semibold tracking-[0.2em] text-[#ded1a3] uppercase">
                Member Portal
              </span>
            </span>
          </div>
        </div>

        <nav
          aria-label="Member portal navigation"
          className="relative z-10 flex-1 space-y-6 overflow-y-auto px-3.5 py-5"
        >
          {navGroups.map((section) => (
            <div key={section.group}>
              <p className="px-3 text-[10px] font-semibold tracking-[0.18em] text-white/55 uppercase">
                {section.group}
              </p>
              <ul className="mt-2 space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  const isPending = pendingHref === item.href;
                  const locked = requiresStage1 && item.href !== "/account/profiles/new";
                  if (locked) {
                    return (
                      <li key={item.href}>
                        <div
                          aria-disabled="true"
                          title="Complete Stage 1 profile details first"
                          className="flex cursor-not-allowed items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-medium text-white/40"
                        >
                          <span className="flex items-center gap-3">
                            <Icon className="h-4 w-4 shrink-0 text-white/30" aria-hidden="true" />
                            <span>{item.label}</span>
                          </span>
                          <Lock className="h-3.5 w-3.5 shrink-0 text-white/35" aria-hidden="true" />
                        </div>
                      </li>
                    );
                  }
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => {
                          if (item.href !== pathname) {
                            setPendingNav({ href: item.href, from: pathname });
                          }
                        }}
                        className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${active
                          ? "bg-white/15 text-white ring-1 ring-[#ded1a3]/45 backdrop-blur-xs"
                          : "text-white/80 hover:bg-white/10 hover:text-white"
                          }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${active ? "text-[#ded1a3]" : "text-white/60"
                              }`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </span>
                        {isPending ? (
                          <WeddingRingsSpinner size="sm" />
                        ) : item.badge ? (
                          <span className="rounded-full bg-[var(--accent-pink)] px-2 py-0.5 text-[10px] font-semibold text-white tabular-nums">
                            {item.badge}
                          </span>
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
          <div className="relative z-10 border-t border-white/10 p-4">
            <Link
              href="/"
              className="inline-flex min-h-[38px] w-full items-center gap-2 rounded-xl border border-white/25 bg-[#19181f]/65 px-3 py-2 text-xs font-semibold text-white shadow-sm backdrop-blur-md transition hover:bg-white/20"
            >
              <Home className="h-3.5 w-3.5 text-[#ded1a3]" aria-hidden="true" />
              <span>Public Website</span>
            </Link>
          </div>
        ) : (
          <div className="relative z-10 border-t border-white/10 p-4 text-[11px] leading-relaxed text-white/75">
            Submit your Biodata &amp; await Admin verification to unlock the rest of the website.
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="relative flex min-h-screen flex-1 flex-col bg-[#faf9f1] bg-[url('/images/member-portal-bg.jpg')] bg-[length:100%_100%] bg-fixed bg-center lg:pl-64">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[#faf9f1]/55 lg:left-64"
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
                        const locked = requiresStage1 && item.href !== "/account/profiles/new";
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
