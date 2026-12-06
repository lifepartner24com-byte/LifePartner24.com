"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import type { listStaffLedgerEntries } from "@/server/dal";
import { apiRequest, formatInrFromPaise, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { ConfirmModal } from "./ConfirmModal";
import { StatusBadge } from "./UiPrimitives";

type LedgerData = ReturnType<typeof listStaffLedgerEntries>;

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
  const [planId, setPlanId] = useState(initialData.activePlans[0]?.id ?? "");
  const [amountRupees, setAmountRupees] = useState(() => {
    const p = initialData.activePlans[0];
    return p ? String(p.pricePaise / 100) : "";
  });
  const [mode, setMode] = useState<"upi" | "bank_transfer" | "cash">("upi");
  const [transactionRef, setTransactionRef] = useState("");
  const [receivedOn, setReceivedOn] = useState(initialData.todayIstDate);
  const [notes, setNotes] = useState("");
  const [overrideReason, setOverrideReason] = useState("");
  const [voidTargetId, setVoidTargetId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = async () => {
    const next = await apiRequest<LedgerData>("/api/admin/ledger");
    setData(next);
  };

  const recordReceipt = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("record");
    try {
      await apiRequest("/api/admin/ledger", {
        method: "POST",
        csrfToken,
        body: {
          action: "record",
          caseId,
          planId,
          amountPaise: Math.round(Number(amountRupees) * 100),
          mode,
          transactionRef: transactionRef.trim() || null,
          receivedOn,
          notes: notes.trim() || null,
          amountOverrideReason: overrideReason.trim() || null,
        },
      });
      setTransactionRef("");
      setNotes("");
      setOverrideReason("");
      await reload();
      pushToast("Off-site receipt recorded. Click Verify to confirm receipt.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not record receipt.", "error");
    } finally {
      setBusy(null);
    }
  };

  const runEntryAction = async (action: "verify" | "verify_void", entryId: string) => {
    setBusy(entryId);
    try {
      await apiRequest("/api/admin/ledger", {
        method: "POST",
        csrfToken,
        body: { action, entryId },
      });
      await reload();
      pushToast(
        action === "verify" ? "Receipt verified and audit logged." : "Void confirmed.",
        "success",
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Action could not be completed.", "error");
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
          reason: cleanReason,
        },
      });
      setVoidTargetId(null);
      await reload();
      pushToast("Receipt voided and audit logged.", "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not request void.", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="lp-card p-6 sm:p-8">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-1 h-5 w-5 text-[#C6B16D]" aria-hidden="true" />
          <div>
            <p className="lp-eyebrow">Audit-Logged Accounting</p>
            <h1 className="mt-1 font-display text-3xl font-semibold text-[#303039]">
              Off-Site Payment Ledger
            </h1>
            <p className="mt-1 text-sm text-[#69686A]">
              Record and verify membership receipts confirmed during verification calls. Never store
              raw UPI IDs or 9+ digit bank/card numbers in notes or references.
            </p>
          </div>
        </div>
      </header>

      <form onSubmit={(e) => void recordReceipt(e)} className="lp-card space-y-4 p-6">
        <h2 className="font-display text-2xl font-semibold text-[#303039]">
          Record Off-Site Receipt
        </h2>
        <div className="grid gap-4 text-xs sm:grid-cols-3">
          <label className="lp-label block">
            Case (ConsentVerified / PaymentPending)
            <select
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              required
              className="lp-input mt-1"
            >
              {data.selectableCases.length === 0 ? (
                <option value="">No eligible cases awaiting payment</option>
              ) : (
                data.selectableCases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.refCode} ({c.state})
                  </option>
                ))
              )}
            </select>
          </label>
          <label className="lp-label block">
            Membership Plan
            <select
              value={planId}
              onChange={(e) => {
                setPlanId(e.target.value);
                const pl = data.activePlans.find((x) => x.id === e.target.value);
                if (pl) setAmountRupees(String(pl.pricePaise / 100));
              }}
              className="lp-input mt-1"
            >
              {data.activePlans.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name} ({formatInrFromPaise(pl.pricePaise)})
                </option>
              ))}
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
        </div>

        <div className="grid gap-4 text-xs sm:grid-cols-3">
          <label className="lp-label block">
            Mode
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as typeof mode)}
              className="lp-input mt-1"
            >
              <option value="upi">UPI UTR</option>
              <option value="bank_transfer">Bank Transfer (NEFT/IMPS UTR)</option>
              <option value="cash">Cash Receipt</option>
            </select>
          </label>
          <label className="lp-label block">
            UTR / Reference (Alphanumeric 6–30)
            <input
              type="text"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="UTR1234567890"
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
        </div>

        <div className="grid gap-4 text-xs sm:grid-cols-2">
          <label className="lp-label block">
            Notes (No UPI IDs or account numbers)
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="lp-input mt-1"
            />
          </label>
          <label className="lp-label block">
            Amount Override Reason (if amount differs from plan)
            <input
              type="text"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              className="lp-input mt-1"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={busy === "record" || !caseId || !planId}
          className="lp-btn-primary px-5 py-2.5 text-xs"
        >
          Record Receipt
        </button>
      </form>

      <div className="lp-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E6E1D3] bg-[#F1EFE4] text-[#303039]">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Receipt # / Ref
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Plan &amp; Amount
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Mode / UTR
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Status
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Administrator Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6E1D3]">
              {data.entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="px-4 py-3">
                    <p className="font-mono font-semibold text-[#303039]">
                      {entry.receiptNo ?? "—"}
                    </p>
                    <p className="text-[#69686A]">
                      Case {entry.refCode} · {formatIstDateTime(entry.recordedAt)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-[#303039]">
                      {formatInrFromPaise(entry.amountPaise)}
                    </p>
                    <p className="text-[#69686A]">{entry.planName}</p>
                  </td>
                  <td className="px-4 py-3 font-mono text-[#303039]">
                    {entry.mode} · {entry.transactionRef ?? "Cash"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={entry.status} />
                    {entry.voidedBy && entry.status === "verified" ? (
                      <p className="mt-1 text-[#996B1D]">Void initiated</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {entry.status === "recorded" ? (
                        <button
                          type="button"
                          disabled={busy === entry.id}
                          onClick={() => void runEntryAction("verify", entry.id)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#2E7D4F] px-3 py-1 font-medium text-white disabled:opacity-50"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Verify Receipt</span>
                        </button>
                      ) : null}
                      {entry.status === "verified" && !entry.voidedBy ? (
                        <button
                          type="button"
                          onClick={() => setVoidTargetId(entry.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-[#B43C3C]/40 px-3 py-1 font-medium text-[#B43C3C]"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Initiate Void</span>
                        </button>
                      ) : null}
                      {entry.status === "verified" && entry.voidedBy ? (
                        <button
                          type="button"
                          disabled={busy === entry.id}
                          onClick={() => void runEntryAction("verify_void", entry.id)}
                          className="rounded-full bg-[#B43C3C] px-3 py-1 font-medium text-white disabled:opacity-50"
                        >
                          Confirm Void
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(voidTargetId)}
        title="Void Verified Receipt?"
        description="This permanently marks the ledger entry as voided and appends an immutable audit log record."
        confirmLabel="Confirm Void"
        confirmTone="danger"
        reasonInputLabel="Void Reason (do not enter UPI IDs or 9+ digit account/card numbers)"
        reasonPlaceholder="e.g., Duplicate receipt entry or amount typo"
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
