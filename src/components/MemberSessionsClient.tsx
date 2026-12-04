"use client";

import { useState } from "react";
import { MonitorSmartphone, LogOut } from "lucide-react";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";

export interface MemberSessionRow {
  id: string;
  uaSummary: string;
  createdAt: number;
  lastSeenAt: number;
  isCurrent: boolean;
}

export function MemberSessionsClient({
  csrfToken,
  initialSessions,
}: {
  csrfToken: string;
  initialSessions: MemberSessionRow[];
}) {
  const { pushToast } = useAppShell();
  const [sessions, setSessions] = useState(initialSessions);
  const [busyId, setBusyId] = useState<string | null>(null);

  const revoke = async (sessionId: string) => {
    setBusyId(sessionId);
    try {
      await apiRequest("/api/auth/sessions", {
        method: "DELETE",
        csrfToken,
        body: { sessionId },
      });
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      pushToast("Device session signed out.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not revoke session.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h1 className="font-display text-3xl font-semibold">Active Sessions</h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Sign out any device you no longer recognize.
        </p>
      </header>

      <ul className="space-y-3">
        {sessions.map((s) => (
          <li
            key={s.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
          >
            <div className="flex items-start gap-3">
              <MonitorSmartphone
                className="mt-1 h-5 w-5 text-[var(--accent-gold-text)]"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold">
                  {s.uaSummary}{" "}
                  {s.isCurrent ? (
                    <span className="ml-1 rounded-full bg-[var(--accent-gold-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-gold-text)]">
                      This Device
                    </span>
                  ) : null}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  Last active: {formatIstDateTime(s.lastSeenAt)} · Signed in:{" "}
                  {formatIstDateTime(s.createdAt)}
                </p>
              </div>
            </div>

            {!s.isCurrent ? (
              <button
                type="button"
                disabled={busyId === s.id}
                onClick={() => void revoke(s.id)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--status-danger)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--status-danger)] hover:bg-red-500/10 disabled:opacity-50"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
