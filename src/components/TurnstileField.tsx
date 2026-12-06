"use client";

import { useEffect, useRef } from "react";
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

/**
 * Cloudflare Turnstile widget. Renders only when NEXT_PUBLIC_TURNSTILE_SITE_KEY
 * is configured. Without a key nothing is rendered (no manual checkbox); spam
 * protection then relies on the server-side honeypot and durable rate limits,
 * and production deployments must configure Turnstile (enforced server-side).
 */
export function TurnstileField({
  onChange,
}: {
  value?: string;
  onChange: (token: string) => void;
}) {
  const siteKey =
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ??
    process.env.TURNSTILE_SITE_KEY;
  const containerRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (!siteKey) return;
    let cancelled = false;
    const tryRender = () => {
      if (cancelled || !containerRef.current || !window.turnstile) return false;
      containerRef.current.innerHTML = "";
      window.turnstile.render(containerRef.current, {
        sitekey: siteKey,
        callback: (token: string) => onChangeRef.current(token),
      });
      return true;
    };
    if (tryRender()) return;
    const timer = window.setInterval(() => {
      if (tryRender()) window.clearInterval(timer);
    }, 300);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [siteKey]);

  if (!siteKey) return null;

  return (
    <div className="space-y-1.5">
      <Script
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
      />
      <div ref={containerRef} />
    </div>
  );
}
