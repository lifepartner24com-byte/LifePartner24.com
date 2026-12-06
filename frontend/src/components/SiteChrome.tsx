"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowUp,
  Check,
  Copy,
  LockKeyhole,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Phone,
  ShieldAlert,
  UserRound,
  X,
} from "lucide-react";
import type { PublicNavVisibility } from "@/lib/contracts";
import { apiRequest, BRAND_CONTACT } from "@/lib/format";

export function BrandWordmark() {
  return (
    <span className="inline-flex items-baseline">
      <span>Lifepartner24</span>
      <span className="ml-[0.02em] font-sans text-[0.58em] leading-none font-bold tracking-tight">
        .com
      </span>
    </span>
  );
}

export function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={label ?? `Copy ${text}`}
      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-gold)]"
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 text-[var(--status-success)]" aria-hidden="true" />
          <span>Copied</span>
        </>
      ) : (
        <>
          <Copy className="h-3 w-3" aria-hidden="true" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

export function FraudNoticeCard({ compact = false }: { compact?: boolean }) {
  return (
    <aside
      aria-label="Payment and verification note"
      className={`flex items-start gap-3 rounded-xl border border-[var(--accent-gold-light)] bg-[var(--accent-gold-soft)] ${
        compact ? "p-3.5 text-xs" : "p-4 text-sm"
      } text-[var(--ink-primary)]`}
    >
      <ShieldAlert
        className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]"
        aria-hidden="true"
      />
      <p className="leading-relaxed">
        Payment and plan details are informed personally during your first verification call. No
        online payment is collected on this website.
      </p>
    </aside>
  );
}

export function PublicHeader({
  isMemberSignedIn,
  isAdminSignedIn = false,
  csrfToken = null,
}: {
  navVisibility: PublicNavVisibility;
  isMemberSignedIn: boolean;
  isAdminSignedIn?: boolean;
  csrfToken?: string | null;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const drawerRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = drawerRef.current;
    if (!dlg) return;
    if (drawerOpen && !dlg.open) {
      dlg.showModal();
    } else if (!drawerOpen && dlg.open) {
      dlg.close();
    }
  }, [drawerOpen]);

  const navItems: Array<{ href: string; label: string }> = [
    { href: "/", label: "Home" },
    { href: "/how-it-works", label: "How It Works" },
    { href: "/event-management", label: "Event Management" },
    { href: "/contact", label: "Contact" },
  ];

  const isSignedIn = isAdminSignedIn || isMemberSignedIn;
  const accountHref = isAdminSignedIn ? "/admin" : "/account";
  const accountLabel = isAdminSignedIn ? "Admin Dashboard" : "My Account";

  const handleLogout = async () => {
    if (!csrfToken) return;
    setLoggingOut(true);
    try {
      await apiRequest(isAdminSignedIn ? "/api/admin/auth/logout" : "/api/auth/logout", {
        method: "POST",
        csrfToken,
      });
    } finally {
      setLoggingOut(false);
      setDrawerOpen(false);
      router.push("/");
      router.refresh();
    }
  };

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[var(--ink-primary)] focus:px-4 focus:py-2 focus:text-[var(--white)]"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/95 backdrop-blur-sm">
        <div className="lp-container grid h-[68px] grid-cols-[auto_1fr_auto] items-center gap-4">
          <Link
            href="/"
            aria-label="Lifepartner24.com Matrimony Home"
            className="inline-flex shrink-0 items-center gap-2.5"
          >
            <Image
              src="/brand/logo.jpg"
              alt="Lifepartner24.com Matrimony logo"
              width={400}
              height={400}
              priority
              unoptimized
              className="h-11 w-auto rounded-md bg-[var(--white)] object-contain"
            />
            <span className="leading-tight">
              <span className="block font-display text-lg font-semibold tracking-tight text-[var(--ink-primary)] sm:text-xl">
                <BrandWordmark />
              </span>
              <span className="block text-[10px] font-semibold tracking-[0.22em] text-[var(--accent-gold-text)] uppercase">
                Matrimony
              </span>
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden items-center justify-center gap-9 lg:flex"
          >
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`border-b-2 py-1 text-sm font-medium whitespace-nowrap transition-colors ${
                    active
                      ? "border-[var(--accent-gold)] text-[var(--ink-primary)]"
                      : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center justify-end gap-3">
            {isSignedIn ? (
              <div className="hidden items-center gap-3 lg:flex">
                <Link
                  href={accountHref}
                  aria-label={accountLabel}
                  className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:text-[var(--accent-gold-text)]"
                >
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--accent-gold)] text-[var(--accent-gold-text)]">
                    <UserRound className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <span>{accountLabel}</span>
                </Link>
                {csrfToken ? (
                  <button
                    type="button"
                    disabled={loggingOut}
                    onClick={() => void handleLogout()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent-gold)] hover:text-[var(--ink-primary)]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Logout</span>
                  </button>
                ) : null}
              </div>
            ) : (
              <Link
                href="/login"
                className="hidden items-center gap-2 text-sm font-medium text-[var(--ink-primary)] transition-colors hover:text-[var(--accent-gold-text)] lg:inline-flex"
              >
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--accent-gold)] text-[var(--accent-gold-text)]">
                  <UserRound className="h-4 w-4" aria-hidden="true" />
                </span>
                <span>Login</span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-primary)] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <dialog
        ref={drawerRef}
        closedby="any"
        onCancel={(e) => {
          e.preventDefault();
          setDrawerOpen(false);
        }}
        onClick={(e) => {
          if (e.target === drawerRef.current) setDrawerOpen(false);
        }}
        onClose={() => setDrawerOpen(false)}
        aria-label="Mobile navigation"
        className="ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(86vw,20rem)] border-l border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-5 text-[var(--ink-primary)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
          <span className="font-display text-lg">Menu</span>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-surface-subtle)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Mobile links" className="mt-4 flex flex-col gap-1">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setDrawerOpen(false)}
              aria-current={pathname === item.href ? "page" : undefined}
              className={`flex min-h-[48px] items-center rounded-lg px-3 text-[0.95rem] font-medium hover:bg-[var(--bg-surface-subtle)] ${
                pathname === item.href
                  ? "text-[var(--accent-gold-text)]"
                  : "text-[var(--ink-primary)]"
              }`}
            >
              {item.label}
            </Link>
          ))}

          {isSignedIn ? (
            <>
              <Link
                href={accountHref}
                onClick={() => setDrawerOpen(false)}
                className="lp-btn lp-btn-primary mt-4"
              >
                {accountLabel}
              </Link>
              {csrfToken ? (
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => void handleLogout()}
                  className="lp-btn lp-btn-secondary mt-2"
                >
                  Logout
                </button>
              ) : null}
            </>
          ) : (
            <>
              <Link
                href="/login"
                onClick={() => setDrawerOpen(false)}
                className="lp-btn lp-btn-primary mt-4"
              >
                Login
              </Link>
              <Link
                href="/register"
                onClick={() => setDrawerOpen(false)}
                className="lp-btn lp-btn-secondary mt-2"
              >
                Create Your Profile
              </Link>
            </>
          )}
        </nav>

        <div className="mt-6 border-t border-[var(--border-subtle)] pt-4">
          <p className="lp-eyebrow">Call us</p>
          <div className="mt-2 flex flex-col gap-2">
            {BRAND_CONTACT.phones.map((ph) => (
              <a
                key={ph.href}
                href={ph.href}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-3 text-sm font-medium"
              >
                <Phone className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
                <span>{ph.display}</span>
              </a>
            ))}
          </div>
        </div>
      </dialog>
    </>
  );
}

export function PublicFooter() {
  const year = new Date().getFullYear();
  const links = [
    { href: "/", label: "Home" },
    { href: "/how-it-works", label: "How It Works" },
    { href: "/event-management", label: "Event Management" },
    { href: "/contact", label: "Contact" },
  ];

  return (
    <footer className="mt-20 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
      <div className="lp-container py-12">
        <div className="grid gap-10 md:grid-cols-[1.4fr_1fr_1.4fr]">
          <div>
            <p className="font-display text-xl">
              <BrandWordmark /> Matrimony
            </p>
            <p className="mt-3 max-w-sm text-sm text-[var(--ink-secondary)]">
              A trusted, privacy-first matrimonial platform bringing compatible individuals and
              families together. {BRAND_CONTACT.communities}.
            </p>
          </div>

          <nav aria-label="Footer navigation">
            <p className="lp-eyebrow">Quick Links</p>
            <ul className="mt-3 space-y-2 text-sm">
              {links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink-primary)]"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="space-y-2.5 text-sm text-[var(--ink-secondary)]">
            <p className="lp-eyebrow">Contact</p>
            <p className="mt-3 flex items-start gap-2">
              <MapPin
                className="mt-1 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                aria-hidden="true"
              />
              <span>{BRAND_CONTACT.address}</span>
            </p>
            <p className="flex items-center gap-2">
              <Mail
                className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                aria-hidden="true"
              />
              <a
                href={`mailto:${BRAND_CONTACT.email}`}
                className="break-all hover:text-[var(--ink-primary)]"
              >
                {BRAND_CONTACT.email}
              </a>
            </p>
            {BRAND_CONTACT.phones.map((ph) => (
              <p key={ph.href} className="flex items-center gap-2">
                <Phone
                  className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                  aria-hidden="true"
                />
                <a href={ph.href} className="hover:text-[var(--ink-primary)]">
                  {ph.display}
                </a>
              </p>
            ))}
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-5 text-xs text-[var(--ink-muted)] sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} Lifepartner24.com Matrimony. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Link href="/legal/privacy" className="hover:text-[var(--ink-primary)]">
              Privacy Policy
            </Link>
            <Link href="/legal/terms" className="hover:text-[var(--ink-primary)]">
              Terms and Conditions
            </Link>
            <Link
              href="/admin/login"
              aria-label="Admin Login"
              title="Admin Login"
              className="inline-flex items-center justify-center rounded-md p-1.5 text-[var(--ink-muted)] transition-colors hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--ink-primary)]"
            >
              <LockKeyhole className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}

function subscribeCookieChoice(cb: () => void): () => void {
  window.addEventListener("lp24-cookie-change", cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener("lp24-cookie-change", cb);
    window.removeEventListener("storage", cb);
  };
}

function getCookieDismissedSnapshot(): boolean {
  try {
    if (window.localStorage.getItem("lp24_cookie_choice")) return true;
    return document.cookie.split(";").some((c) => c.trim().startsWith("lp24_cookie_choice="));
  } catch {
    return true;
  }
}

function persistCookieChoice(record: string): void {
  try {
    window.localStorage.setItem("lp24_cookie_choice", record);
  } catch {
    // Ignore storage errors
  }
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `lp24_cookie_choice=${encodeURIComponent(record)}; Max-Age=31536000; Path=/; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie errors
  }
}

export function CookieConsentBanner() {
  const dismissed = useSyncExternalStore(
    subscribeCookieChoice,
    getCookieDismissedSnapshot,
    () => true,
  );
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const [sessionHidden, setSessionHidden] = useState(false);

  // Record first impression so the banner shows only once per browser even if user navigates away
  useEffect(() => {
    if (dismissed) return;
    const markSeen = () => {
      if (!getCookieDismissedSnapshot()) {
        persistCookieChoice(`essential_only:analytics=false:${Date.now()}`);
      }
    };
    window.addEventListener("pagehide", markSeen);
    const timer = window.setTimeout(markSeen, 4000);
    return () => {
      window.removeEventListener("pagehide", markSeen);
      window.clearTimeout(timer);
    };
  }, [dismissed]);

  if (dismissed || sessionHidden) return null;

  const choose = (choice: "essential_only" | "accept_all") => {
    const record =
      choice === "accept_all"
        ? `accept_all:analytics=${analyticsEnabled}:${Date.now()}`
        : `essential_only:analytics=false:${Date.now()}`;
    persistCookieChoice(record);
    setSessionHidden(true);
    window.dispatchEvent(new Event("lp24-cookie-change"));
  };

  return (
    <aside
      aria-label="Cookie preference banner"
      className="fixed inset-x-3 bottom-3 z-30 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--ink-secondary)] shadow-[var(--shadow-elevated)] sm:right-auto sm:max-w-md"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-[var(--ink-primary)]">Cookies &amp; Privacy</p>
        <button
          type="button"
          onClick={() => choose("essential_only")}
          aria-label="Close cookie banner"
          className="rounded-md p-0.5 text-[var(--ink-muted)] hover:bg-[var(--bg-surface-subtle)] hover:text-[var(--ink-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <p className="mt-1">
        Lifepartner24.com uses strictly necessary cookies for login sessions and security. No
        third-party advertising trackers are used.
      </p>
      <div className="mt-2.5 flex flex-wrap gap-4 border-t border-[var(--border-subtle)] pt-2">
        <label className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
          <input type="checkbox" checked disabled className="h-3.5 w-3.5 rounded" />
          <span>Necessary (Always On)</span>
        </label>
        <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-[var(--ink-primary)]">
          <input
            type="checkbox"
            checked={analyticsEnabled}
            onChange={(e) => setAnalyticsEnabled(e.target.checked)}
            className="h-3.5 w-3.5 rounded"
          />
          <span>Analytics (Optional)</span>
        </label>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => choose("essential_only")}
          className="lp-btn lp-btn-quiet lp-btn-sm flex-1"
        >
          Reject optional
        </button>
        <button
          type="button"
          onClick={() => choose("accept_all")}
          className="lp-btn lp-btn-secondary lp-btn-sm flex-1"
        >
          Accept selected
        </button>
      </div>
    </aside>
  );
}

export function BackToTopButton() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 480);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!show) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Back to top"
      className="fixed right-4 bottom-4 z-20 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--accent-gold)]"
    >
      <ArrowUp className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

export function PublicShell({
  navVisibility,
  isMemberSignedIn,
  isAdminSignedIn = false,
  csrfToken = null,
  bare = false,
  children,
}: {
  navVisibility: PublicNavVisibility;
  isMemberSignedIn: boolean;
  isAdminSignedIn?: boolean;
  csrfToken?: string | null;
  bare?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <PublicHeader
        navVisibility={navVisibility}
        isMemberSignedIn={isMemberSignedIn}
        isAdminSignedIn={isAdminSignedIn}
        csrfToken={csrfToken}
      />
      <main id="main-content" className={bare ? "flex-1" : "lp-container flex-1 py-10 sm:py-14"}>
        {children}
      </main>
      <PublicFooter />
      <CookieConsentBanner />
      <BackToTopButton />
    </div>
  );
}
