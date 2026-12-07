"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { apiRequest } from "@/lib/format";

export function MemberShell({
  csrfToken,
  unreadNotifications = 0,
  children,
}: {
  csrfToken: string;
  unreadNotifications?: number;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [drawerOpen, setDrawerOpen] = useState(false);

  const logout = async () => {
    try {
      await apiRequest("/api/auth/logout", {
        method: "POST",
        csrfToken,
      });
    } catch {
      // Session already expired or signed out
    } finally {
      router.push("/login");
      router.refresh();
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
        { href: "/account/profiles/new", label: "Profile", icon: UserRound },
        { href: "/account/suggestions", label: "Find Matches", icon: Sparkles },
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
    pathname === href || (href !== "/account" && pathname.startsWith(href));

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
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-[var(--border-subtle)] lg:bg-[var(--bg-surface)]">
        <div className="flex h-16 items-center border-b border-[var(--border-subtle)] px-5">
          <Link href="/" className="inline-flex items-center gap-2.5">
            <Image
              src="/brand/logo.jpg"
              alt="Lifepartner24 Matrimony logo"
              width={400}
              height={400}
              unoptimized
              className="h-9 w-9 rounded-lg bg-[var(--white)] object-contain p-0.5"
            />
            <span className="leading-tight">
              <span className="block font-display text-base font-semibold tracking-tight text-[var(--ink-primary)]">
                Lifepartner24
              </span>
              <span className="block text-[10px] font-semibold tracking-[0.2em] text-[var(--accent-gold-text)] uppercase">
                Member Portal
              </span>
            </span>
          </Link>
        </div>

        <nav
          aria-label="Member portal navigation"
          className="flex-1 space-y-6 overflow-y-auto px-3.5 py-5"
        >
          {navGroups.map((section) => (
            <div key={section.group}>
              <p className="px-3 text-[10px] font-semibold tracking-[0.18em] text-[var(--ink-muted)] uppercase">
                {section.group}
              </p>
              <ul className="mt-2 space-y-1">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        className={`flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm font-medium transition ${
                          active
                            ? "bg-[var(--accent-gold-soft)] text-[var(--ink-primary)] ring-1 ring-[var(--accent-gold)]/45"
                            : "text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--ink-primary)]"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              active ? "text-[var(--accent-gold-text)]" : "text-[var(--ink-muted)]"
                            }`}
                            aria-hidden="true"
                          />
                          <span>{item.label}</span>
                        </span>
                        {item.badge ? (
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

        <div className="border-t border-[var(--border-subtle)] p-4">
          <Link
            href="/"
            className="lp-btn lp-btn-quiet lp-btn-sm w-full justify-start"
          >
            <Home className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <span>Public Website</span>
          </Link>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-h-screen flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur">
          <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawerOpen((v) => !v)}
                aria-label={drawerOpen ? "Close member navigation" : "Open member navigation"}
                aria-expanded={drawerOpen}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] lg:hidden"
              >
                {drawerOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
              <div>
                <p className="text-[11px] font-semibold tracking-[0.16em] text-[var(--accent-gold-text)] uppercase lg:hidden">
                  Member Portal
                </p>
                <p className="font-display text-lg font-semibold text-[var(--ink-primary)]">
                  {activeLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <Link href="/" className="lp-btn lp-btn-quiet lp-btn-sm sm:hidden">
                Home
              </Link>
              <button
                type="button"
                onClick={() => void logout()}
                className="lp-btn lp-btn-quiet lp-btn-sm"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Logout</span>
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
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setDrawerOpen(false)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-medium ${
                              active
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

        <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-7 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
