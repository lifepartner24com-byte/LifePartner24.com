"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  CheckSquare,
  ClipboardList,
  CreditCard,
  HeartHandshake,
  LogOut,
  Mail,
  Calendar,
  CalendarClock,
  Settings,
} from "lucide-react";
import type { RoleKey } from "@/server/dal";
import { apiRequest } from "@/lib/format";
import { ThemeToggleButton } from "./SiteChrome";

export function DeskShell({
  csrfToken,
  displayName,
  roles,
  children,
}: {
  csrfToken: string;
  displayName: string;
  roles: RoleKey[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const isAdmin = roles.includes("admin");
  const isDesk = roles.includes("registration_desk") || isAdmin;
  const isMatchmaker = roles.includes("matchmaker") || isAdmin;
  const isAccounts = roles.includes("accounts") || isAdmin;

  const logout = async () => {
    try {
      await apiRequest("/api/desk/auth/logout", {
        method: "POST",
        csrfToken,
      });
    } finally {
      router.push("/desk/login");
      router.refresh();
    }
  };

  const navLinks = [
    { href: "/desk/queue", label: "Queue", icon: ClipboardList, show: isDesk || isMatchmaker },
    { href: "/desk/review", label: "Moderation & Flags", icon: CheckSquare, show: isDesk || isMatchmaker },
    { href: "/desk/ledger", label: "Ledger", icon: CreditCard, show: isAccounts || isDesk },
    { href: "/desk/introductions", label: "Introductions", icon: HeartHandshake, show: isDesk || isMatchmaker },
    { href: "/desk/meetings", label: "Meetings", icon: CalendarClock, show: isDesk || isMatchmaker },
    { href: "/desk/enquiries", label: "Event Enquiries", icon: Calendar, show: isDesk },
    { href: "/desk/messages", label: "Contact Messages", icon: Mail, show: isDesk },
    { href: "/desk/admin", label: "Admin Console", icon: Settings, show: isAdmin },
  ].filter((x) => x.show);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)] pb-10">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[var(--ink-primary)] focus:px-4 focus:py-2 focus:text-[var(--bg-surface)]"
      >
        Skip to content
      </a>

      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-[64px] max-w-[1360px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link href="/desk/queue" className="inline-flex items-center">
              <Image
                src="/brand/logo-light.svg"
                alt="Lifepartner24 Staff Desk"
                width={170}
                height={42}
                unoptimized
                className="h-8 w-auto dark:hidden"
              />
              <Image
                src="/brand/logo-dark.svg"
                alt="Lifepartner24 Staff Desk"
                width={170}
                height={42}
                unoptimized
                className="hidden h-8 w-auto dark:block"
              />
            </Link>
            <span className="rounded-full border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-2.5 py-0.5 text-[11px] font-semibold">
              Staff Desk
            </span>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <span className="hidden font-medium text-[var(--ink-secondary)] sm:inline">
              {displayName} ({roles.join(", ")})
            </span>
            <ThemeToggleButton />
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 font-semibold hover:border-[var(--accent-gold)]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        <nav
          aria-label="Staff workspace navigation"
          className="mx-auto flex max-w-[1360px] gap-2 overflow-x-auto px-4 pb-3 sm:px-6 lg:px-8"
        >
          {navLinks.map((item) => {
            const Icon = item.icon;
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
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

      <main id="main-content" className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
