"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Home,
  LogOut,
  MonitorSmartphone,
  PlusCircle,
  Settings,
  Shield,
  Sparkles,
  UserRound,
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

  const logout = async () => {
    try {
      await apiRequest("/api/auth/logout", {
        method: "POST",
        csrfToken,
      });
    } finally {
      router.push("/login");
      router.refresh();
    }
  };

  const links = [
    { href: "/account", label: "Overview", icon: UserRound },
    { href: "/account/profiles/new", label: "New Profile", icon: PlusCircle },
    { href: "/account/suggestions", label: "Matches", icon: Sparkles },
    {
      href: "/account/notifications",
      label: unreadNotifications > 0 ? `Notices (${unreadNotifications})` : "Notices",
      icon: Bell,
    },
    { href: "/account/privacy", label: "Privacy & Data", icon: Shield },
    { href: "/account/settings", label: "Settings", icon: Settings },
    { href: "/account/sessions", label: "Sessions", icon: MonitorSmartphone },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)] pb-12">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[var(--ink-primary)] focus:px-4 focus:py-2 focus:text-[var(--white)]"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="lp-container flex h-[68px] items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <Image
                src="/brand/logo.jpg"
                alt="Lifepartner24 Matrimony logo"
                width={400}
                height={400}
                unoptimized
                className="h-10 w-auto rounded-md bg-[var(--white)] object-contain"
              />
              <span className="leading-tight">
                <span className="block font-display text-lg font-semibold tracking-tight text-[var(--ink-primary)]">
                  Lifepartner24
                </span>
                <span className="block text-[10px] font-semibold tracking-[0.22em] text-[var(--accent-gold-text)] uppercase">
                  Matrimony
                </span>
              </span>
            </Link>
            <span className="hidden rounded-full border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold-text)] sm:inline">
              Member Account
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--ink-primary)]"
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Home</span>
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-gold)]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Member portal navigation"
          className="lp-container flex gap-2 overflow-x-auto pb-3"
        >
          {links.map((item) => {
            const Icon = item.icon;
            const active =
              pathname === item.href ||
              (item.href !== "/account" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </header>

      <main id="main-content" className="lp-container flex-1 py-8">
        {children}
      </main>
    </div>
  );
}
