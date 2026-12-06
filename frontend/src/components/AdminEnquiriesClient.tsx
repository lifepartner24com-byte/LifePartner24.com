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
      <header className="lp-card p-6 sm:p-8">
        <p className="lp-eyebrow">Inbound Submissions</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-[#303039]">
          Event Enquiries &amp; Contact Messages
        </h1>
        <p className="mt-1 text-sm text-[#69686A]">
          All enquiries are encrypted at rest and decrypted only inside the administrator console.
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab("enquiries")}
            className={`rounded-full border px-4 py-2 text-xs font-medium ${
              tab === "enquiries"
                ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                : "border-[#E6E1D3] bg-[#FFFFFF] text-[#69686A]"
            }`}
          >
            Event Enquiries ({enquiries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("messages")}
            className={`rounded-full border px-4 py-2 text-xs font-medium ${
              tab === "messages"
                ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                : "border-[#E6E1D3] bg-[#FFFFFF] text-[#69686A]"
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
        <div className="space-y-4">
          {activeItems.map((item) => (
            <section key={item.id} className="lp-card p-6">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-semibold text-[#303039]">{item.name}</h2>
                  <p className="mt-0.5 text-xs text-[#69686A]">
                    {item.phone} {item.email ? `· ${item.email}` : ""} ·{" "}
                    {formatIstDateTime(item.createdAt)}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#8E7735]">
                    {item.subjectLabel} {item.metaLabel ? `(${item.metaLabel})` : ""}
                  </p>
                </div>
                <StatusBadge label={item.status} />
              </div>

              <p className="mt-3 rounded-xl border border-[#E6E1D3] bg-[#F1EFE4] p-3.5 text-sm text-[#303039]">
                {item.message}
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {(["contacted", "quoted", "won", "lost", "closed"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={busyId === item.id || item.status === st}
                    onClick={() => void updateLead(tab, item.id, st)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium capitalize transition ${
                      item.status === st
                        ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                        : "border-[#E6E1D3] bg-[#FFFFFF] text-[#69686A] hover:border-[#C6B16D] hover:text-[#303039]"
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
