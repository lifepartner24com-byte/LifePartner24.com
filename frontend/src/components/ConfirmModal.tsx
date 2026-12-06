"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, X } from "lucide-react";

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  confirmTone?: "danger" | "primary";
  requiredTypedWord?: string;
  reasonInputLabel?: string;
  reasonPlaceholder?: string;
  minReasonLength?: number;
  isBusy?: boolean;
  onConfirm: (reasonText?: string) => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmModal({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  confirmTone = "primary",
  requiredTypedWord,
  reasonInputLabel,
  reasonPlaceholder,
  minReasonLength = 4,
  isBusy = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [typedWord, setTypedWord] = useState("");
  const [reasonText, setReasonText] = useState("");

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const wordMatches =
    !requiredTypedWord ||
    typedWord.trim().toUpperCase() === requiredTypedWord.trim().toUpperCase();
  const reasonValid =
    !reasonInputLabel || reasonText.trim().length >= minReasonLength;

  const resetAndCancel = () => {
    setTypedWord("");
    setReasonText("");
    onCancel();
  };

  return (
    <dialog
      ref={dialogRef}
      closedby="any"
      onCancel={(e) => {
        e.preventDefault();
        resetAndCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) {
          resetAndCancel();
        }
      }}
      aria-labelledby="confirm-modal-title"
      className="m-auto w-[min(92vw,28rem)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-[var(--ink-primary)] shadow-[var(--shadow-elevated)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertTriangle
            className={`mt-0.5 h-5 w-5 shrink-0 ${
              confirmTone === "danger"
                ? "text-[var(--status-danger)]"
                : "text-[var(--accent-gold-text)]"
            }`}
            aria-hidden="true"
          />
          <div>
            <h2 id="confirm-modal-title" className="font-display text-xl font-semibold">
              {title}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--ink-secondary)]">{description}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={resetAndCancel}
          aria-label="Close confirmation dialog"
          className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-surface-subtle)]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {reasonInputLabel ? (
        <div className="mt-4">
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
            {reasonInputLabel}
            <input
              type="text"
              value={reasonText}
              onChange={(e) => setReasonText(e.target.value)}
              placeholder={reasonPlaceholder ?? "Enter reason..."}
              className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
            />
          </label>
        </div>
      ) : null}

      {requiredTypedWord ? (
        <div className="mt-4">
          <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
            Type <span className="font-mono text-[var(--status-danger)]">{requiredTypedWord}</span> to confirm
            <input
              type="text"
              value={typedWord}
              onChange={(e) => setTypedWord(e.target.value)}
              autoComplete="off"
              className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--ink-primary)]"
              placeholder={requiredTypedWord}
            />
          </label>
        </div>
      ) : null}

      <div className="mt-6 flex justify-end gap-2.5">
        <button
          type="button"
          onClick={resetAndCancel}
          disabled={isBusy}
          className="min-h-[40px] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-2 text-sm font-medium text-[var(--ink-primary)] hover:opacity-90 disabled:opacity-50"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={!wordMatches || !reasonValid || isBusy}
          onClick={() => {
            const capturedReason = reasonText.trim();
            setTypedWord("");
            setReasonText("");
            void onConfirm(capturedReason || undefined);
          }}
          className={`min-h-[40px] rounded-lg px-4 py-2 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
            confirmTone === "danger"
              ? "bg-[var(--status-danger)] hover:opacity-90"
              : "bg-[var(--ink-primary)] text-[var(--bg-surface)] hover:opacity-90"
          }`}
        >
          {isBusy ? "Working..." : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
