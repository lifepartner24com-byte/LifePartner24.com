"use client";

import { useState } from "react";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

export interface AdminLeadItem {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  subjectLabel: string;
  metaLabel?: string | null;
  message: string;
  status: string;
  notes: string | null;
  createdAt: number;
}

export function AdminEnquiriesClient({
  csrfToken,
  initialEnquiries,
  initialMessages,
}: {
  csrfToken: string;
  initialEnquiries: AdminLeadItem[];
  initialMessages: AdminLeadItem[];
}) {
  const { pushToast } = useAppShell();
  const [tab, setTab] = useState<"enquiries" | "messages">("enquiries");
  const [enquiries, setEnquiries] = useState(initialEnquiries);
  const [messages, setMessages] = useState(initialMessages);
  const [busyId, setBusyId] = useState<string | null>(null);

  const updateLead = async (
    kind: "enquiries" | "messages",
    id: string,
    status: "new" | "contacted" | "quoted" | "won" | "lost" | "closed",
  ) => {
    setBusyId(id);
    const endpoint = kind === "enquiries" ? "/api/admin/enquiries" : "/api/admin/messages";
    const idKey = kind === "enquiries" ? "enquiryId" : "messageId";
    try {
      await apiRequest(endpoint, {
        method: "POST",
        csrfToken,
        body: { [idKey]: id, status },
      });
      if (kind === "enquiries") {
        setEnquiries((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
      } else {
        setMessages((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
      }
      pushToast(`Status updated to ${status}.`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update status.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const activeItems = tab === "enquiries" ? enquiries : messages;

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="lp-eyebrow">Inbound Submissions</p>
          <h1 className="mt-1 !text-3xl">Event Enquiries &amp; Messages</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Encrypted at rest and decrypted only inside the administrator console.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          <button
            type="button"
            onClick={() => setTab("enquiries")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              tab === "enquiries"
                ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Event Enquiries ({enquiries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("messages")}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
              tab === "messages"
                ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Contact Messages ({messages.length})
          </button>
        </div>
      </header>

      {activeItems.length === 0 ? (
        <EmptyStateCard
          title="No submissions yet"
          description="Submitted enquiries and contact requests will appear here for follow-up."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {activeItems.map((item) => (
            <section key={item.id} className="lp-card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
                      {item.name}
                    </h2>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      {item.phone} {item.email ? `· ${item.email}` : ""} ·{" "}
                      {formatIstDateTime(item.createdAt)}
                    </p>
                    <p className="mt-1.5 text-xs font-medium text-[var(--accent-gold-text)]">
                      {item.subjectLabel} {item.metaLabel ? `(${item.metaLabel})` : ""}
                    </p>
                  </div>
                  <StatusBadge label={item.status} />
                </div>

                <p className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]/70 p-3.5 text-sm leading-relaxed text-[var(--ink-primary)]">
                  {item.message}
                </p>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] pt-3.5">
                {(["contacted", "quoted", "won", "lost", "closed"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={busyId === item.id || item.status === st}
                    onClick={() => void updateLead(tab, item.id, st)}
                    className={`rounded-lg border px-3 py-1 text-xs font-medium capitalize transition ${
                      item.status === st
                        ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]"
                        : "border-[var(--border-subtle)] bg-white text-[var(--ink-secondary)] hover:border-[var(--accent-gold)] hover:text-[var(--ink-primary)]"
                    } disabled:opacity-50`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
