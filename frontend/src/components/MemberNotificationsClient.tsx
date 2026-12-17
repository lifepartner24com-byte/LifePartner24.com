"use client";

import { useState } from "react";
import { CheckCheck } from "lucide-react";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard } from "./UiPrimitives";

export interface MemberNotificationRow {
  id: string;
  templateKey: string;
  vars: string;
  status: string;
  createdAt: number;
  readAt: number | null;
}

function renderTemplatedText(templateKey: string, varsJson: string): string {
  let vars: Record<string, string> = {};
  try {
    vars = JSON.parse(varsJson) as Record<string, string>;
  } catch {
    vars = {};
  }
  const ref = vars.ref ?? "your case";
  const sla = vars.sla ?? "office hours";
  switch (templateKey) {
      case "request_received":
        return `We received your profile request ${ref}. Our team will call you within ${sla}.`;
      case "missed_call":
        return `We tried calling you regarding ${ref}. Request a callback anytime from your dashboard.`;
      case "stage2_open":
        return `Stage 2 biodata, photos, and privacy controls are now open for ${ref}.`;
      case "stage2_unlocked":
        return `Update for ${ref}. Please open your Biodata tab to make any requested updates.`;
      case "changes_requested":
        return `Our team will call you regarding updates for ${ref}.`;
      case "profile_active":
        return `Profile ${ref} is now active.`;
      case "new_suggestion":
        return `A new match summary is waiting for your review under ${ref}.`;
      case "match_interest":
        return "Someone sent you a match interest! Open Find Matches → Incoming Requests to review and respond.";
      case "match_mutual":
        return "You have a Mutual Match! Our office will coordinate a meeting for both families.";
      case "match_confirmed":
        return `Congratulations! Your match for ${ref} has been confirmed. Your profile is now private and removed from Find Matches.`;
      case "match_rejected":
        return `Following your meeting for ${ref}, this match did not proceed. Your profile remains active and eligible in Find Matches.`;
      case "match_closed_other_matched":
        return "Your match request was automatically closed because the member has mutually matched with another profile. You can continue exploring other profiles in Find Matches.";
      case "match_declined":
        return "A match interest was declined by the other family.";
      case "desk_will_call":
        return `Our team will call you soon regarding ${ref}.`;
      case "case_closed":
        return `Case ${ref} has been closed.`;
    default:
      return `Update for ${ref}. Please check your account dashboard.`;
  }
}

export function MemberNotificationsClient({
  csrfToken,
  initialItems,
}: {
  csrfToken: string;
  initialItems: MemberNotificationRow[];
}) {
  const { pushToast } = useAppShell();
  const [items, setItems] = useState(initialItems);

  const markRead = async (notificationId: string) => {
    setItems((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, readAt: Date.now() } : n)),
    );
    try {
      await apiRequest("/api/account/notifications", {
        method: "PATCH",
        csrfToken,
        body: { notificationId },
      });
    } catch {
      pushToast("Could not update notification status.", "error");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-5">
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-card)] sm:p-6">
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">Notifications</h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Notifications never contain another member&apos;s personal details.
        </p>
      </header>

      {items.length === 0 ? (
        <EmptyStateCard
          title="No notifications yet"
          description="Updates about verification calls, match interests, and scheduled meetings appear here."
          actionHref="/account"
          actionLabel="Back to Overview"
        />
      ) : (
        <ul className="space-y-3">
          {items.map((n) => (
            <li
              key={n.id}
              className={`flex flex-wrap items-start justify-between gap-3 rounded-2xl border p-4 sm:p-5 ${
                n.readAt
                  ? "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  : "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]/60"
              }`}
            >
              <div>
                <p className="text-sm font-medium text-[var(--ink-primary)]">
                  {renderTemplatedText(n.templateKey, n.vars)}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  {formatIstDateTime(n.createdAt)}
                </p>
              </div>
              {!n.readAt ? (
                <button
                  type="button"
                  onClick={() => void markRead(n.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold hover:border-[var(--accent-gold)]"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Mark read</span>
                </button>
              ) : (
                <span className="text-xs text-[var(--ink-muted)]">Read</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
