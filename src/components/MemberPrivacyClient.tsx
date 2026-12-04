"use client";

import { useState, type FormEvent } from "react";
import { Download, FileEdit, Trash2 } from "lucide-react";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { ConfirmModal } from "./ConfirmModal";
import { BusyButtonContent, StatusBadge } from "./UiPrimitives";

export interface PrivacyRequestRow {
  id: string;
  profileId: string | null;
  kind: string;
  status: string;
  legalHoldReason: string | null;
  requestedAt: number;
  completedAt: number | null;
  exportId: string | null;
  exportExpiresAt: number | null;
}

export function MemberPrivacyClient({
  csrfToken,
  profiles,
  initialRequests,
}: {
  csrfToken: string;
  profiles: Array<{ profileId: string; subjectName: string }>;
  initialRequests: PrivacyRequestRow[];
}) {
  const { pushToast } = useAppShell();
  const [requests, setRequests] = useState(initialRequests);
  const [selectedProfileId, setSelectedProfileId] = useState(profiles[0]?.profileId ?? "");
  const [correctionDetails, setCorrectionDetails] = useState("");
  const [deleteKind, setDeleteKind] = useState<"delete_profile" | "delete_account" | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const refreshList = async () => {
    const res = await apiRequest<{ requests: PrivacyRequestRow[] }>("/api/account/privacy");
    setRequests(res.requests);
  };

  const requestExport = async () => {
    setBusy("export");
    try {
      await apiRequest("/api/account/privacy", {
        method: "POST",
        csrfToken,
        body: { kind: "export" },
      });
      await refreshList();
      pushToast("Encrypted data export archive ready for download.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not generate export.", "error");
    } finally {
      setBusy(null);
    }
  };

  const submitCorrection = async (e: FormEvent) => {
    e.preventDefault();
    if (!correctionDetails.trim()) return;
    setBusy("correction");
    try {
      await apiRequest("/api/account/privacy", {
        method: "POST",
        csrfToken,
        body: {
          kind: "correction",
          profileId: selectedProfileId || null,
          details: correctionDetails.trim(),
        },
      });
      setCorrectionDetails("");
      await refreshList();
      pushToast("Correction request submitted to our desk.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not submit correction.", "error");
    } finally {
      setBusy(null);
    }
  };

  const confirmDeletion = async () => {
    if (!deleteKind) return;
    setBusy("delete");
    try {
      await apiRequest("/api/account/privacy", {
        method: "POST",
        csrfToken,
        body: {
          kind: deleteKind,
          profileId: deleteKind === "delete_profile" ? selectedProfileId || null : null,
          confirmationText: "DELETE",
        },
      });
      setDeleteKind(null);
      await refreshList();
      pushToast("Deletion request submitted for processing.", "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not request deletion.", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
          DPDP Act 2023 Rights
        </p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Privacy & Data Controls</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Download your personal data archive, request identity corrections, or request profile/account
          deletion. Financial tax/ledger records remain retained as required by Indian law.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-2 font-semibold">
            <Download className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <h2 className="font-display text-xl">Download My Data (JSON)</h2>
          </div>
          <p className="mt-2 text-xs text-[var(--ink-secondary)]">
            Generates an encrypted 24-hour export containing your account, profiles, cases, and
            consent log summary.
          </p>
          <button
            type="button"
            disabled={busy === "export"}
            onClick={() => void requestExport()}
            className="mt-4 inline-flex min-h-[42px] items-center rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] disabled:opacity-50"
          >
            <BusyButtonContent busy={busy === "export"} idleLabel="Generate Data Export" />
          </button>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <div className="flex items-center gap-2 font-semibold">
            <FileEdit className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <h2 className="font-display text-xl">Request Identity Correction</h2>
          </div>
          <form onSubmit={(e) => void submitCorrection(e)} className="mt-3 space-y-3">
            {profiles.length > 0 ? (
              <select
                value={selectedProfileId}
                onChange={(e) => setSelectedProfileId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
              >
                {profiles.map((p) => (
                  <option key={p.profileId} value={p.profileId}>
                    {p.subjectName}
                  </option>
                ))}
              </select>
            ) : null}
            <textarea
              required
              rows={2}
              value={correctionDetails}
              onChange={(e) => setCorrectionDetails(e.target.value)}
              placeholder="Describe the locked name, gender, or DOB correction needed..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={busy === "correction"}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-2 text-xs font-semibold hover:border-[var(--accent-gold)]"
            >
              Submit Correction Request
            </button>
          </form>
        </section>
      </div>

      {/* Deletion Controls */}
      <section className="rounded-2xl border border-[var(--status-danger)]/40 bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2 text-[var(--status-danger)]">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <h2 className="font-display text-xl font-semibold">Delete Profile or Account</h2>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-secondary)]">
          Destructive actions require confirmation. Statutory ledger/invoice rows are locked and
          anonymized/retained only as required by tax regulations.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          {profiles.length > 0 ? (
            <button
              type="button"
              onClick={() => setDeleteKind("delete_profile")}
              className="rounded-xl border border-[var(--status-danger)]/50 px-4 py-2 text-xs font-semibold text-[var(--status-danger)] hover:bg-red-500/10"
            >
              Request Profile Deletion
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setDeleteKind("delete_account")}
            className="rounded-xl bg-[var(--status-danger)] px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            Request Full Account Deletion
          </button>
        </div>
      </section>

      {/* Request History */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h2 className="font-display text-xl font-semibold">Your Privacy Requests</h2>
        {requests.length === 0 ? (
          <p className="mt-2 text-xs text-[var(--ink-muted)]">No requests submitted yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--ink-muted)]">
                  <th scope="col" className="pb-2 font-semibold">
                    Kind
                  </th>
                  <th scope="col" className="pb-2 font-semibold">
                    Requested
                  </th>
                  <th scope="col" className="pb-2 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="pb-2 font-semibold">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 font-medium">{r.kind}</td>
                    <td className="py-2.5">{formatIstDateTime(r.requestedAt)}</td>
                    <td className="py-2.5">
                      <StatusBadge label={r.status} />
                    </td>
                    <td className="py-2.5">
                      {r.exportId ? (
                        <a
                          href={`/api/account/privacy/export/${encodeURIComponent(r.exportId)}`}
                          className="inline-flex items-center gap-1 font-semibold text-[var(--accent-gold-text)] underline"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Download JSON</span>
                        </a>
                      ) : r.legalHoldReason ? (
                        <span className="text-[var(--ink-muted)]">{r.legalHoldReason}</span>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmModal
        open={Boolean(deleteKind)}
        title={
          deleteKind === "delete_account"
            ? "Request Full Account Deletion?"
            : "Request Profile Deletion?"
        }
        description="This submits a formal deletion request to our privacy administrator and withdraws open activity."
        confirmLabel="Submit Deletion Request"
        confirmTone="danger"
        requiredTypedWord="DELETE"
        isBusy={busy === "delete"}
        onConfirm={() => void confirmDeletion()}
        onCancel={() => setDeleteKind(null)}
      />
    </div>
  );
}
