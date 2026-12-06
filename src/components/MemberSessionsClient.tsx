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
      <header className="lp-card p-6 sm:p-8">
        <p className="lp-eyebrow">Security</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-[#303039]">
          Active Sessions
        </h1>
        <p className="mt-1 text-sm text-[#69686A]">
          Review and sign out any device you no longer recognize.
        </p>
      </header>

      <ul className="space-y-3">
        {sessions.map((s) => (
          <li
            key={s.id}
            className="lp-card flex flex-wrap items-center justify-between gap-3 p-5"
          >
            <div className="flex items-start gap-3">
              <MonitorSmartphone
                className="mt-1 h-5 w-5 text-[#C6B16D]"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-[#303039]">
                  {s.uaSummary}{" "}
                  {s.isCurrent ? (
                    <span className="ml-1 rounded-full border border-[#DED1A3] bg-[#F1EFE4] px-2.5 py-0.5 text-[11px] font-medium text-[#303039]">
                      This Device
                    </span>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-[#69686A]">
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
                className="lp-btn-quiet border-[#B43C3C]/30 px-3 py-1.5 text-xs text-[#B43C3C] hover:border-[#B43C3C]"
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
