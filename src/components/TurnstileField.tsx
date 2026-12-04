"use client";

import { useEffect, useId, useRef } from "react";
import Script from "next/script";

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: { sitekey: string; callback: (token: string) => void },
      ) => string;
    };
  }
}

export function TurnstileField({
  value,
  onChange,
}: {
  value: string;
  onChange: (token: string) => void;
}) {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const containerRef = useRef<HTMLDivElement>(null);
  const checkboxId = useId();

  useEffect(() => {
    if (!siteKey || !containerRef.current || !window.turnstile) return;
    containerRef.current.innerHTML = "";
    window.turnstile.render(containerRef.current, {
      sitekey: siteKey,
      callback: (token: string) => onChange(token),
    });
  }, [siteKey, onChange]);

  if (siteKey) {
    return (
      <div className="space-y-1.5">
        <Script
          src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
          strategy="afterInteractive"
        />
        <div ref={containerRef} />
        <p className="text-xs text-[var(--ink-muted)]">Protected by Cloudflare Turnstile</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3">
      <label
        htmlFor={checkboxId}
        className="flex cursor-pointer items-center gap-2.5 text-sm font-medium text-[var(--ink-primary)]"
      >
        <input
          id={checkboxId}
          type="checkbox"
          checked={value === "dev-verified"}
          onChange={(e) => onChange(e.target.checked ? "dev-verified" : "")}
          className="h-4 w-4 rounded"
        />
        <span>Verification check (local environment)</span>
      </label>
    </div>
  );
}
