"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, PlusCircle, Shield, Sparkles, Bell, MonitorSmartphone, User } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { MobileStickyCallBar, ThemeToggleButton } from "./SiteChrome";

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
    { href: "/account", label: "Dashboard", icon: User },
    { href: "/account/profiles/new", label: "New Registration", icon: PlusCircle },
    { href: "/account/suggestions", label: "Suggestions", icon: Sparkles },
    {
      href: "/account/notifications",
      label: unreadNotifications > 0 ? `Notifications (${unreadNotifications})` : "Notifications",
      icon: Bell,
    },
    { href: "/account/privacy", label: "Privacy & Data", icon: Shield },
    { href: "/account/sessions", label: "Sessions", icon: MonitorSmartphone },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)] pb-20 md:pb-8">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[var(--ink-primary)] focus:px-4 focus:py-2 focus:text-[var(--bg-surface)]"
      >
        Skip to content
      </a>

      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-[68px] max-w-[960px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link href="/account" className="inline-flex items-center gap-2">
            <Image
              src="/brand/logo-light.svg"
              alt="Lifepartner24 Matrimony"
              width={180}
              height={46}
              unoptimized
              className="h-9 w-auto dark:hidden"
            />
            <Image
              src="/brand/logo-dark.svg"
              alt="Lifepartner24 Matrimony"
              width={180}
              height={46}
              unoptimized
              className="hidden h-9 w-auto dark:block"
            />
          </Link>

          <div className="flex items-center gap-2">
            <ThemeToggleButton />
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 text-xs font-semibold hover:border-[var(--accent-gold)]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Member portal navigation"
          className="mx-auto flex max-w-[960px] gap-2 overflow-x-auto px-4 pb-3 sm:px-6 lg:px-8"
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
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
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

      <main id="main-content" className="mx-auto w-full max-w-[960px] flex-1 px-4 py-7 sm:px-6 lg:px-8">
        {children}
      </main>

      <MobileStickyCallBar />
    </div>
  );
}
