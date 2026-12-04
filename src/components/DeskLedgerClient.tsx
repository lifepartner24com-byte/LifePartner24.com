"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import type { listStaffLedgerEntries } from "@/server/dal";
import { apiRequest, formatInrFromPaise, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { ConfirmModal } from "./ConfirmModal";
import { StatusBadge } from "./UiPrimitives";

type LedgerData = ReturnType<typeof listStaffLedgerEntries>;

export function DeskLedgerClient({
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
    const next = await apiRequest<LedgerData>("/api/desk/ledger");
    setData(next);
  };

  const recordReceipt = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("record");
    try {
      await apiRequest("/api/desk/ledger", {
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
      pushToast("Off-site receipt recorded. Awaiting second Accounts/Admin verification.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not record receipt.", "error");
    } finally {
      setBusy(null);
    }
  };

  const runEntryAction = async (
    action: "verify" | "verify_void",
    entryId: string,
  ) => {
    setBusy(entryId);
    try {
      await apiRequest("/api/desk/ledger", {
        method: "POST",
        csrfToken,
        body: { action, entryId },
      });
      await reload();
      pushToast(
        action === "verify" ? "Receipt verified (2-person rule passed)." : "Void verified.",
        "success",
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Action blocked.", "error");
    } finally {
      setBusy(null);
    }
  };

  const confirmRequestVoid = async (reasonText?: string) => {
    const cleanReason = reasonText?.trim() ?? "";
    if (!voidTargetId || cleanReason.length < 4) return;
    setBusy(voidTargetId);
    try {
      await apiRequest("/api/desk/ledger", {
        method: "POST",
        csrfToken,
        body: { action: "request_void", entryId: voidTargetId, voidReason: cleanReason },
      });
      setVoidTargetId(null);
      await reload();
      pushToast("Void requested. Second staff verifier must confirm.", "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not request void.", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h1 className="font-display text-3xl font-semibold">Manual Off-Site Ledger (2-Person Rule)</h1>
        <div
          role="note"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-[var(--status-warning)]/50 bg-[var(--accent-gold-soft)] p-3.5 text-xs text-[var(--ink-primary)]"
        >
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
          <p className="font-medium">
            NEVER enter a payer UPI ID (@), bank account number, IFSC, or card number in any field.
            Record only alphanumeric UTR/reference numbers (6–30 chars). Verifier must be a different
            staff member from Recorder.
          </p>
        </div>
      </header>

      <form
        onSubmit={(e) => void recordReceipt(e)}
        className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
      >
        <h2 className="font-display text-2xl font-semibold">Record Offline Receipt (P14)</h2>
        <div className="grid gap-4 sm:grid-cols-3 text-xs">
          <label className="block font-medium">
            Case (PaymentPending / ConsentVerified)
            <select
              required
              value={caseId}
              onChange={(e) => setCaseId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            >
              <option value="">Select case...</option>
              {data.selectableCases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.refCode} ({c.state})
                </option>
              ))}
            </select>
          </label>
          <label className="block font-medium">
            Plan
            <select
              required
              value={planId}
              onChange={(e) => {
                setPlanId(e.target.value);
                const pl = data.activePlans.find((x) => x.id === e.target.value);
                if (pl) setAmountRupees(String(pl.pricePaise / 100));
              }}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            >
              {data.activePlans.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name} ({formatInrFromPaise(pl.pricePaise)})
                </option>
              ))}
            </select>
          </label>
          <label className="block font-medium">
            Amount (INR)
            <input
              type="number"
              required
              min={1}
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-3 text-xs">
          <label className="block font-medium">
            Mode
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as typeof mode)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            >
              <option value="upi">UPI UTR</option>
              <option value="bank_transfer">Bank Transfer (NEFT/IMPS UTR)</option>
              <option value="cash">Cash Receipt</option>
            </select>
          </label>
          <label className="block font-medium">
            UTR / Reference (Alphanumeric 6–30, NO @ or bank digits)
            <input
              type="text"
              value={transactionRef}
              onChange={(e) => setTransactionRef(e.target.value)}
              placeholder="UTR1234567890"
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 font-mono"
            />
          </label>
          <label className="block font-medium">
            Received Date
            <input
              type="date"
              required
              value={receivedOn}
              onChange={(e) => setReceivedOn(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 text-xs">
          <label className="block font-medium">
            Notes (Warning: NO UPI IDs or 9+ digit account/card numbers)
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
          </label>
          <label className="block font-medium">
            Amount Override Reason (required if amount differs from plan)
            <input
              type="text"
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={busy === "record" || !caseId || !planId}
          className="rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-xs font-semibold text-[var(--bg-surface)] disabled:opacity-50"
        >
          Record Receipt
        </button>
      </form>

      <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
            <tr>
              <th scope="col" className="px-4 py-3 font-semibold">
                Receipt # / Ref
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Plan & Amount
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Mode / UTR
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                Status
              </th>
              <th scope="col" className="px-4 py-3 font-semibold">
                2-Person Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {data.entries.map((entry) => {
              const isRecorder = entry.recordedBy === data.currentStaffId;
              const isVoidInitiator = entry.voidedBy === data.currentStaffId;
              return (
                <tr key={entry.id}>
                  <td className="px-4 py-3">
                    <p className="font-mono font-semibold">{entry.receiptNo ?? "—"}</p>
                    <p className="text-[var(--ink-muted)]">
                      Case {entry.refCode} · {formatIstDateTime(entry.recordedAt)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold">{formatInrFromPaise(entry.amountPaise)}</p>
                    <p className="text-[var(--ink-muted)]">{entry.planName}</p>
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {entry.mode} · {entry.transactionRef ?? "Cash"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={entry.status} />
                    {entry.voidedBy && entry.status === "verified" ? (
                      <p className="mt-1 text-[var(--status-warning)]">Void pending 2nd verify</p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {entry.status === "recorded" ? (
                        <button
                          type="button"
                          disabled={isRecorder || busy === entry.id}
                          onClick={() => void runEntryAction("verify", entry.id)}
                          title={
                            isRecorder ? "Different verifier required (2-person rule)" : "Verify"
                          }
                          className="inline-flex items-center gap-1 rounded-lg bg-[var(--status-success)] px-2.5 py-1 font-semibold text-white disabled:opacity-40"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isRecorder ? "2nd Staff Required" : "Verify"}</span>
                        </button>
                      ) : null}
                      {entry.status === "verified" && !entry.voidedBy ? (
                        <button
                          type="button"
                          onClick={() => setVoidTargetId(entry.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--status-danger)]/40 px-2.5 py-1 font-semibold text-[var(--status-danger)]"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Request Void</span>
                        </button>
                      ) : null}
                      {entry.status === "verified" && entry.voidedBy ? (
                        <button
                          type="button"
                          disabled={isVoidInitiator || busy === entry.id}
                          onClick={() => void runEntryAction("verify_void", entry.id)}
                          className="rounded-lg bg-[var(--status-danger)] px-2.5 py-1 font-semibold text-white disabled:opacity-40"
                        >
                          {isVoidInitiator ? "2nd Staff Required" : "Confirm Void"}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={Boolean(voidTargetId)}
        title="Request Void of Verified Receipt?"
        description="A second staff member must confirm this void before it takes effect."
        confirmLabel="Submit Void Request"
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
