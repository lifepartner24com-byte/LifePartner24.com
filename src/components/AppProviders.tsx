"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { CheckCircle2, Info, AlertCircle, X } from "lucide-react";

type ThemeMode = "light" | "dark";

interface ToastItem {
  id: number;
  message: string;
  tone: "success" | "info" | "error";
}

interface AppContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  pushToast: (message: string, tone?: ToastItem["tone"]) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function subscribeTheme(cb: () => void): () => void {
  const mql = window.matchMedia("(prefers-color-scheme: dark)");
  window.addEventListener("lp24-theme-change", cb);
  window.addEventListener("storage", cb);
  mql.addEventListener("change", cb);
  return () => {
    window.removeEventListener("lp24-theme-change", cb);
    window.removeEventListener("storage", cb);
    mql.removeEventListener("change", cb);
  };
}

function getThemeSnapshot(): ThemeMode {
  try {
    const saved = window.localStorage.getItem("lp24_theme");
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

function TopRouteProgressBar() {
  const pathname = usePathname();
  const [navigating, setNavigating] = useState(false);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href || !href.startsWith("/") || href.startsWith("//") || href === pathname) return;
      setNavigating(true);
    };
    document.addEventListener("click", onDocClick, { capture: true });
    return () => document.removeEventListener("click", onDocClick, { capture: true });
  }, [pathname]);

  useEffect(() => {
    if (!navigating) return;
    const timer = window.setTimeout(() => setNavigating(false), 350);
    return () => window.clearTimeout(timer);
  }, [pathname, navigating]);

  if (!navigating) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-[var(--accent-gold-soft)]"
    >
      <div className="animate-route-bar h-full w-1/2 bg-[var(--accent-gold)]" />
    </div>
  );
}

export function useAppShell() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useAppShell must be used inside AppProviders");
  }
  return ctx;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  const theme = useSyncExternalStore<ThemeMode>(
    subscribeTheme,
    getThemeSnapshot,
    () => "light",
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = getThemeSnapshot() === "dark" ? "light" : "dark";
    try {
      window.localStorage.setItem("lp24_theme", next);
    } catch {
      // Ignore
    }
    window.dispatchEvent(new Event("lp24-theme-change"));
  }, []);

  const pushToast = useCallback((message: string, tone: ToastItem["tone"] = "info") => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <AppContext.Provider value={{ theme, toggleTheme, pushToast }}>
          <TopRouteProgressBar />
          {children}
          <div
            aria-live="polite"
            className="pointer-events-none fixed right-4 bottom-20 z-50 flex w-[min(92vw,24rem)] flex-col gap-2 sm:bottom-4"
          >
            {toasts.map((toast) => (
              <div
                key={toast.id}
                role="status"
                className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
              >
                {toast.tone === "success" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success)]" aria-hidden="true" />
                ) : toast.tone === "error" ? (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]" aria-hidden="true" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
                )}
                <span className="flex-1">{toast.message}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((x) => x.id !== toast.id))}
                  aria-label="Dismiss notification"
                  className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </AppContext.Provider>
      </MotionConfig>
    </QueryClientProvider>
  );
}
