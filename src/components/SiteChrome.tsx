"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUp,
  Check,
  Copy,
  Mail,
  MapPin,
  Menu,
  Moon,
  Phone,
  ShieldAlert,
  Sun,
  X,
} from "lucide-react";
import type { PublicNavVisibility } from "@/server/dal";
import { BRAND_CONTACT } from "@/lib/format";
import { useAppShell } from "./AppProviders";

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
      className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--accent-gold)]"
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
      aria-label="Fraud prevention notice"
      className={`flex items-start gap-3 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] ${
        compact ? "p-3.5 text-xs" : "p-4 text-sm"
      } text-[var(--ink-primary)]`}
    >
      <ShieldAlert
        className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warning)]"
        aria-hidden="true"
      />
      <p className="leading-relaxed">{BRAND_CONTACT.fraudNotice}</p>
    </aside>
  );
}

export function ThemeToggleButton() {
  const { theme, toggleTheme } = useAppShell();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={theme === "dark" ? "Light mode" : "Dark mode"}
      className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--ink-primary)]"
    >
      {theme === "dark" ? (
        <Sun className="h-4 w-4 text-[var(--accent-gold)]" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4" aria-hidden="true" />
      )}
    </button>
  );
}

export function PublicHeader({
  navVisibility,
  isMemberSignedIn,
}: {
  navVisibility: PublicNavVisibility;
  isMemberSignedIn: boolean;
}) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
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
    { href: "/how-it-works", label: "How it Works" },
    ...(navVisibility.about ? [{ href: "/about", label: "About" }] : []),
    ...(navVisibility.plans ? [{ href: "/plans", label: "Plans" }] : []),
    ...(navVisibility.faq ? [{ href: "/faq", label: "FAQ" }] : []),
    ...(navVisibility.successStories
      ? [{ href: "/success-stories", label: "Success Stories" }]
      : []),
    { href: "/event-management", label: "Event Management" },
    { href: "/contact", label: "Contact" },
  ];

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-[var(--ink-primary)] focus:px-4 focus:py-2 focus:text-[var(--bg-surface)]"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-[72px] max-w-[1120px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="Lifepartner24 Matrimony Home"
            className="inline-flex shrink-0 items-center"
          >
            <Image
              src="/brand/logo-light.svg"
              alt="Lifepartner24 Matrimony"
              width={200}
              height={52}
              priority
              unoptimized
              className="h-11 w-auto dark:hidden"
            />
            <Image
              src="/brand/logo-dark.svg"
              alt="Lifepartner24 Matrimony"
              width={200}
              height={52}
              priority
              unoptimized
              className="hidden h-11 w-auto dark:block"
            />
          </Link>

          <nav aria-label="Primary navigation" className="hidden items-center gap-5 lg:flex">
            {navItems.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`text-sm font-medium whitespace-nowrap transition-colors ${
                    active
                      ? "text-[var(--accent-gold-text)] underline decoration-[var(--accent-gold)] underline-offset-4"
                      : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 xl:flex">
              {BRAND_CONTACT.phones.map((ph) => (
                <a
                  key={ph.href}
                  href={ph.href}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-gold)]"
                >
                  <Phone className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
                  <span>{ph.display}</span>
                </a>
              ))}
            </div>

            <ThemeToggleButton />

            <Link
              href={isMemberSignedIn ? "/account" : "/login"}
              className="hidden rounded-full bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-90 sm:inline-flex"
            >
              {isMemberSignedIn ? "My Account" : "Member Login"}
            </Link>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--ink-primary)] lg:hidden"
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
        aria-label="Mobile navigation"
        className="ml-auto mr-0 my-0 h-dvh max-h-dvh w-[min(86vw,21rem)] border-l border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-4">
          <span className="font-display text-lg font-semibold">Menu</span>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-[var(--ink-muted)] hover:bg-[var(--bg-surface-subtle)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Mobile links" className="mt-4 flex flex-col gap-1.5">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setDrawerOpen(false)}
              className="rounded-lg px-3 py-2.5 text-sm font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-surface-subtle)]"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href={isMemberSignedIn ? "/account" : "/login"}
            onClick={() => setDrawerOpen(false)}
            className="mt-3 rounded-lg bg-[var(--ink-primary)] px-4 py-2.5 text-center text-sm font-semibold text-[var(--bg-surface)]"
          >
            {isMemberSignedIn ? "My Account" : "Member Login / Register"}
          </Link>
        </nav>

        <div className="mt-6 border-t border-[var(--border-subtle)] pt-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Registration Desk
          </p>
          <div className="mt-2 flex flex-col gap-2">
            {BRAND_CONTACT.phones.map((ph) => (
              <a
                key={ph.href}
                href={ph.href}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-sm font-medium"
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

export function MobileStickyCallBar() {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/95 px-3 py-2 backdrop-blur-sm md:hidden">
      <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
        {BRAND_CONTACT.phones.map((ph) => (
          <a
            key={ph.href}
            href={ph.href}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-2.5 py-2 text-xs font-semibold text-[var(--bg-surface)]"
          >
            <Phone className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
            <span>{ph.display}</span>
          </a>
        ))}
      </div>
    </div>
  );
}

export function PublicFooter({
  navVisibility,
}: {
  navVisibility: PublicNavVisibility;
}) {
  const year = new Date().getFullYear();

  return (
    <footer className="mt-16 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] pb-24 md:pb-10">
      <div className="mx-auto max-w-[1120px] px-4 py-10 sm:px-6 lg:px-8">
        <FraudNoticeCard compact />

        <div className="mt-8 grid gap-8 md:grid-cols-3">
          <div>
            <p className="font-display text-xl font-semibold text-[var(--ink-primary)]">
              {BRAND_CONTACT.brandName}
            </p>
            <p className="mt-1 text-sm text-[var(--accent-gold-text)] font-medium">
              {BRAND_CONTACT.tagline}
            </p>
            <p className="mt-2 text-xs text-[var(--ink-secondary)]">
              {BRAND_CONTACT.communities}
            </p>
            <p className="mt-2 text-xs text-[var(--ink-muted)]">
              {BRAND_CONTACT.selfDeclaredAgeNotice}
            </p>
          </div>

          <div className="space-y-2.5 text-sm text-[var(--ink-secondary)]">
            <p className="font-semibold text-[var(--ink-primary)]">Contact & Office</p>
            <p className="flex items-start gap-2">
              <MapPin className="mt-1 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
              <span>{BRAND_CONTACT.address}</span>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
              <a
                href={`mailto:${BRAND_CONTACT.email}`}
                className="underline decoration-[var(--accent-gold)]"
              >
                {BRAND_CONTACT.email}
              </a>
              <CopyButton text={BRAND_CONTACT.email} label="Copy contact email" />
            </div>
            <div className="flex flex-col gap-2 pt-1">
              {BRAND_CONTACT.phones.map((ph) => (
                <div key={ph.href} className="flex flex-wrap items-center gap-2">
                  <a
                    href={ph.href}
                    className="inline-flex items-center gap-1 font-medium text-[var(--ink-primary)] underline decoration-[var(--accent-gold)]"
                  >
                    <Phone className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
                    <span>{ph.display}</span>
                  </a>
                  <CopyButton text={ph.display} label={`Copy ${ph.display}`} />
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 text-sm">
            <p className="font-semibold text-[var(--ink-primary)]">Information & Legal (Drafts)</p>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-[var(--ink-secondary)]">
              <li>
                <Link href="/how-it-works" className="hover:text-[var(--ink-primary)] underline">
                  How it Works
                </Link>
              </li>
              <li>
                <Link href="/event-management" className="hover:text-[var(--ink-primary)] underline">
                  Event Management
                </Link>
              </li>
              {navVisibility.about ? (
                <li>
                  <Link href="/about" className="hover:text-[var(--ink-primary)] underline">
                    About Us
                  </Link>
                </li>
              ) : null}
              {navVisibility.plans ? (
                <li>
                  <Link href="/plans" className="hover:text-[var(--ink-primary)] underline">
                    Plans
                  </Link>
                </li>
              ) : null}
              {navVisibility.faq ? (
                <li>
                  <Link href="/faq" className="hover:text-[var(--ink-primary)] underline">
                    FAQ
                  </Link>
                </li>
              ) : null}
              {navVisibility.successStories ? (
                <li>
                  <Link href="/success-stories" className="hover:text-[var(--ink-primary)] underline">
                    Success Stories
                  </Link>
                </li>
              ) : null}
              <li>
                <Link href="/legal/privacy" className="hover:text-[var(--ink-primary)] underline">
                  Privacy Notice
                </Link>
              </li>
              <li>
                <Link href="/legal/terms" className="hover:text-[var(--ink-primary)] underline">
                  Terms of Service
                </Link>
              </li>
              <li>
                <Link href="/legal/refunds" className="hover:text-[var(--ink-primary)] underline">
                  Refund Policy
                </Link>
              </li>
              <li>
                <Link href="/legal/cookies" className="hover:text-[var(--ink-primary)] underline">
                  Cookie Notice
                </Link>
              </li>
              <li>
                <Link href="/legal/grievance" className="hover:text-[var(--ink-primary)] underline">
                  Grievance Redressal
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 border-t border-[var(--border-subtle)] pt-4 text-xs text-[var(--ink-muted)]">
          © {year} Lifepartner24 Matrimony. Legal entity name and GST details pending owner legal review (OI-04 / OI-06).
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
    return Boolean(window.localStorage.getItem("lp24_cookie_choice"));
  } catch {
    return true;
  }
}

export function CookieConsentBanner() {
  const dismissed = useSyncExternalStore(
    subscribeCookieChoice,
    getCookieDismissedSnapshot,
    () => true,
  );
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);

  if (dismissed) return null;

  const choose = (choice: "essential_only" | "accept_all") => {
    const record =
      choice === "accept_all" ? `accept_all:analytics=${analyticsEnabled}:${Date.now()}` : `essential_only:analytics=false:${Date.now()}`;
    try {
      window.localStorage.setItem("lp24_cookie_choice", record);
    } catch {
      // Ignore
    }
    window.dispatchEvent(new Event("lp24-cookie-change"));
  };

  return (
    <aside
      aria-label="Cookie preference banner"
      className="fixed bottom-16 left-4 z-30 max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--ink-secondary)] shadow-[var(--shadow-elevated)] md:bottom-4"
    >
      <p className="font-semibold text-[var(--ink-primary)]">Cookies & Privacy</p>
      <p className="mt-1">
        Lifepartner24 uses strictly necessary cookies for login sessions and security. No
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
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => choose("essential_only")}
          className="min-h-[40px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-1.5 font-semibold text-[var(--ink-primary)] hover:border-[var(--accent-gold)]"
        >
          Reject optional
        </button>
        <button
          type="button"
          onClick={() => choose("accept_all")}
          className="min-h-[40px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--ink-primary)] px-3 py-1.5 font-semibold text-[var(--bg-surface)] hover:opacity-90"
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
    const onScroll = () => setShow(window.scrollY > 320);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!show) return null;

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Back to top"
      className="fixed right-4 bottom-20 z-20 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] shadow-[var(--shadow-card)] hover:border-[var(--accent-gold)] md:bottom-6"
    >
      <ArrowUp className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

export function PublicShell({
  navVisibility,
  isMemberSignedIn,
  children,
}: {
  navVisibility: PublicNavVisibility;
  isMemberSignedIn: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      <PublicHeader
        navVisibility={navVisibility}
        isMemberSignedIn={isMemberSignedIn}
      />
      <main id="main-content" className="mx-auto w-full max-w-[1120px] flex-1 px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>
      <PublicFooter navVisibility={navVisibility} />
      <MobileStickyCallBar />
      <CookieConsentBanner />
      <BackToTopButton />
    </div>
  );
}
