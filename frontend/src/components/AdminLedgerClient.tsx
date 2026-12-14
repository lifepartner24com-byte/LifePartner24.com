"use client";

import { useState, type FormEvent } from "react";
import { Receipt } from "lucide-react";
import type { StaffLedgerData } from "@/lib/contracts";
import { apiRequest, formatInrFromPaise, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { ConfirmModal } from "./ConfirmModal";
import { EmptyStateCard } from "./UiPrimitives";

type LedgerData = StaffLedgerData;

export function AdminLedgerClient({
  csrfToken,
  initialData,
}: {
  csrfToken: string;
  initialData: LedgerData;
}) {
  const { pushToast } = useAppShell();
  const [data, setData] = useState(initialData);
  const [caseId, setCaseId] = useState(initialData.selectableCases[0]?.id ?? "");
  const [amountRupees, setAmountRupees] = useState("5000");
  const [mode, setMode] = useState<"upi" | "cash" | "bank_transfer">("upi");
  const [transactionRef, setTransactionRef] = useState("");
  const [receivedOn, setReceivedOn] = useState(initialData.todayIstDate);
  const [notes, setNotes] = useState("");
  const [voidTargetId, setVoidTargetId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = async () => {
    const next = await apiRequest<LedgerData>("/api/admin/ledger");
    setData(next);
  };

  const recordReceipt = async (e: FormEvent) => {
    e.preventDefault();
    if (!caseId) return;
    setBusy("record");
    try {
      await apiRequest("/api/admin/ledger", {
        method: "POST",
        csrfToken,
        body: {
          action: "record",
          caseId,
          planId: null,
          amountPaise: Math.round(Number(amountRupees) * 100),
          mode,
          transactionRef: transactionRef.trim() || null,
          receivedOn,
          notes: notes.trim() || null,
        },
      });
      setTransactionRef("");
      setNotes("");
      await reload();
      pushToast("Payment receipt saved and synced to user profile.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save receipt.", "error");
    } finally {
      setBusy(null);
    }
  };

  const confirmRequestVoid = async (reasonText?: string) => {
    const cleanReason = reasonText?.trim() ?? "";
    if (!voidTargetId || cleanReason.length < 4) return;
    setBusy(voidTargetId);
    try {
      await apiRequest("/api/admin/ledger", {
        method: "POST",
        csrfToken,
        body: {
          action: "request_void",
          entryId: voidTargetId,
          voidReason: cleanReason,
        },
      });
      setVoidTargetId(null);
      await reload();
      pushToast("Receipt voided.", "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not void receipt.", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="border-b border-[var(--border-subtle)] pb-4 sm:pb-5">
        <div className="flex items-start gap-2.5 sm:gap-3">
          <Receipt className="mt-1 h-5 w-5 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
          <div>
            <p className="lp-eyebrow">Offline Payments</p>
            <h1 className="mt-0.5 !text-2xl sm:mt-1 sm:!text-3xl">Payment Receipts</h1>
            <p className="mt-1 text-xs text-[var(--ink-secondary)] sm:text-sm">
              Store Cash and UPI payment receipts from registered users. Receipts automatically update
              the user&apos;s Amount Paid in Users &amp; Profiles.
            </p>
          </div>
        </div>
      </header>

      <form onSubmit={(e) => void recordReceipt(e)} className="lp-card space-y-3.5 p-4 sm:space-y-4 sm:p-6">
        <h2 className="font-display text-lg font-semibold text-[#303039] sm:text-xl">Add Payment Receipt</h2>

        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 sm:gap-4">
          <label className="lp-label col-span-2 block sm:col-span-1">
            User / Registration
            <select
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              required
              className="lp-input mt-1"
            >
              {data.selectableCases.length === 0 ? (
                <option value="">No active registrations</option>
              ) : (
                data.selectableCases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.subjectName ? `${c.subjectName} (${c.refCode})` : c.refCode}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="lp-label block">
            Amount (INR)
            <input
              type="number"
              required
              min={1}
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="lp-input mt-1"
            />
          </label>

          <label className="lp-label block">
            Payment Mode
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as typeof mode)}
              className="lp-input mt-1"
            >
              <option value="upi">UPI</option>
              <option value="cash">Cash (Office)</option>
              <option value="bank_transfer">Bank Transfer</option>
            </select>
          </label>
        </div>

        <div className="grid gap-4 text-xs sm:grid-cols-3">
          <label className="lp-label block">
            UTR / Receipt Ref (Optional)
            <input
              type="text"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="e.g., UTR12345678"
              className="lp-input mt-1 font-mono"
            />
          </label>

          <label className="lp-label block">
            Received Date
            <input
              type="date"
              required
              value={receivedOn}
              onChange={(e) => setReceivedOn(e.target.value)}
              className="lp-input mt-1"
            />
          </label>

          <label className="lp-label block">
            Notes (Optional)
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Paid at office / UPI verified"
              className="lp-input mt-1"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={busy === "record" || !caseId}
          className="lp-btn-primary w-full px-5 py-2.5 text-xs sm:w-auto"
        >
          {busy === "record" ? "Saving..." : "Save Receipt"}
        </button>
      </form>

      {data.entries.length === 0 ? (
        <EmptyStateCard
          title="No payment receipts yet"
          description="Receipts added above or via Users & Profiles will appear here."
        />
      ) : (
        <>
          {/* Mobile card list */}
          <div className="space-y-2.5 md:hidden">
            {data.entries.map((entry) => (
              <article key={entry.id} className="lp-card space-y-2.5 p-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#303039]">
                      {entry.subjectName ?? "Member"}{" "}
                      <span className="font-mono text-[11px] font-normal text-[#69686A]">
                        ({entry.refCode})
                      </span>
                    </p>
                    <p className="mt-0.5 truncate font-mono text-[11px] text-[#69686A]">
                      {entry.receiptNo ?? "—"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-semibold text-[#303039] tabular-nums">
                      {formatInrFromPaise(entry.amountPaise)}
                    </p>
                    <span
                      className={`text-[11px] font-semibold ${
                        entry.status === "voided" ? "text-[#b43c3c]" : "text-[#2e7d4f]"
                      }`}
                    >
                      {entry.status === "voided" ? "Voided" : "Paid"}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E1D3] pt-2 text-[11px] text-[#69686A]">
                  <div>
                    <span className="font-medium uppercase text-[#303039]">
                      {entry.mode.replace(/_/g, " ")}
                    </span>
                    {entry.transactionRef ? ` · ${entry.transactionRef}` : ""}
                    <span> · {formatIstDateTime(entry.recordedAt)}</span>
                  </div>
                  {entry.status !== "voided" ? (
                    <button
                      type="button"
                      onClick={() => setVoidTargetId(entry.id)}
                      className="font-semibold text-[#b43c3c] underline underline-offset-4"
                    >
                      Void
                    </button>
                  ) : null}
                </div>

                {entry.notes ? <p className="text-[11px] text-[#69686A]">{entry.notes}</p> : null}
                {entry.voidReason ? (
                  <p className="text-[11px] text-[#b43c3c]">Void reason: {entry.voidReason}</p>
                ) : null}
              </article>
            ))}
          </div>

          {/* Desktop table */}
          <div className="lp-card hidden overflow-hidden md:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E6E1D3] bg-[#F1EFE4] text-[#303039]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Receipt # &amp; User
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Amount
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Mode &amp; Reference
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Status
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E1D3]">
                  {data.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[#303039]">
                          {entry.subjectName ?? "Member"}{" "}
                          <span className="font-mono text-[11px] font-normal text-[#69686A]">
                            ({entry.refCode})
                          </span>
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-[#69686A]">
                          {entry.receiptNo ?? "—"} · {formatIstDateTime(entry.recordedAt)}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#303039] tabular-nums">
                        {formatInrFromPaise(entry.amountPaise)}
                      </td>
                      <td className="px-4 py-3 text-[#303039]">
                        <span className="uppercase">{entry.mode.replace(/_/g, " ")}</span>
                        {entry.transactionRef ? ` · ${entry.transactionRef}` : ""}
                        {entry.notes ? (
                          <p className="mt-0.5 text-[11px] text-[#69686A]">{entry.notes}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-semibold capitalize ${
                            entry.status === "voided"
                              ? "text-[#b43c3c]"
                              : "text-[#2e7d4f]"
                          }`}
                        >
                          {entry.status === "voided" ? "Voided" : "Paid"}
                        </span>
                        {entry.voidReason ? (
                          <p className="mt-0.5 text-[11px] text-[#69686A]">{entry.voidReason}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {entry.status !== "voided" ? (
                          <button
                            type="button"
                            onClick={() => setVoidTargetId(entry.id)}
                            className="text-xs font-medium text-[#b43c3c] underline-offset-4 hover:underline"
                          >
                            Void
                          </button>
                        ) : (
                          <span className="text-[var(--ink-muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmModal
        open={Boolean(voidTargetId)}
        title="Void Payment Receipt?"
        description="This marks the receipt as voided and updates the user's Amount Paid."
        confirmLabel="Void Receipt"
        confirmTone="danger"
        reasonInputLabel="Reason"
        reasonPlaceholder="e.g., Duplicate entry or wrong amount"
        minReasonLength={4}
        isBusy={Boolean(voidTargetId && busy === voidTargetId)}
        onConfirm={(reason) => void confirmRequestVoid(reason)}
        onCancel={() => {
          setVoidTargetId(null);
        }}
      />
    </div>
  );
}
