"use client";

import { useState } from "react";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

export interface LeadItem {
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

export function DeskLeadsClient({
  csrfToken,
  title,
  endpoint,
  idFieldName,
  listPropName,
  initialItems,
}: {
  csrfToken: string;
  title: string;
  endpoint: string;
  idFieldName: "enquiryId" | "messageId";
  listPropName: "enquiries" | "messages";
  initialItems: LeadItem[];
}) {
  const { pushToast } = useAppShell();
  const [items, setItems] = useState(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);

  const updateLead = async (
    id: string,
    status: "new" | "contacted" | "quoted" | "won" | "lost" | "closed",
  ) => {
    setBusyId(id);
    try {
      await apiRequest(endpoint, {
        method: "POST",
        csrfToken,
        body: { [idFieldName]: id, status },
      });
      setItems((prev) => prev.map((it) => (it.id === id ? { ...it, status } : it)));
      pushToast(`Status updated to ${status}.`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : `Could not update ${listPropName}.`, "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h1 className="font-display text-3xl font-semibold">{title}</h1>
      </header>

      {items.length === 0 ? (
        <EmptyStateCard
          title="No submissions yet"
          description="Public form submissions appear here encrypted at rest and decrypted only for desk follow-up."
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <section
              key={item.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-base">{item.name}</h2>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {item.phone} {item.email ? `· ${item.email}` : ""} ·{" "}
                    {formatIstDateTime(item.createdAt)}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[var(--accent-gold-text)]">
                    {item.subjectLabel} {item.metaLabel ? `(${item.metaLabel})` : ""}
                  </p>
                </div>
                <StatusBadge label={item.status} />
              </div>

              <p className="mt-3 rounded-xl bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-secondary)]">
                {item.message}
              </p>

              <div className="mt-3 flex flex-wrap gap-2">
                {(["contacted", "quoted", "won", "lost", "closed"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={busyId === item.id || item.status === st}
                    onClick={() => void updateLead(item.id, st)}
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold hover:border-[var(--accent-gold)] disabled:opacity-40"
                  >
                    Mark {st}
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
