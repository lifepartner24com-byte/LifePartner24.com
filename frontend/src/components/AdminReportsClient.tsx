"use client";

import { useState, type FormEvent } from "react";
import type { AdminDashboardMetrics, AdminOverview } from "@/lib/contracts";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { ConfirmModal } from "./ConfirmModal";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";


interface AuditLogRow {
  id: number;
  at: number;
  actorType: string;
  action: string;
  entityType: string;
  entityId: string;
  outcome: string;
  afterHours: number;
}

export function AdminReportsClient({
  csrfToken,
  initialOverview,
  initialMetrics,
  initialAuditLogs,
}: {
  csrfToken: string;
  initialOverview: AdminOverview;
  initialMetrics: AdminDashboardMetrics;
  initialAuditLogs: AuditLogRow[];
}) {
  const { pushToast } = useAppShell();
  const [tab, setTab] = useState<"summary" | "privacy" | "retention" | "audit">("summary");
  const [data, setData] = useState(initialOverview);
  const [auditLogs, setAuditLogs] = useState(initialAuditLogs);
  const [actionFilter, setActionFilter] = useState("");
  const [previewRun, setPreviewRun] = useState<{ runId: string; candidateCount: number } | null>(
    null,
  );
  const [executeModalOpen, setExecuteModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const reloadOverview = async () => {
    const res = await apiRequest<AdminOverview & { metrics: AdminDashboardMetrics }>(
      "/api/admin/overview",
    );
    setData(res);
  };

  const loadAudit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setBusy(true);
    try {
      const qs = actionFilter.trim()
        ? `&action=${encodeURIComponent(actionFilter.trim())}`
        : "";
      const res = await apiRequest<{ auditLogs: AuditLogRow[] }>(
        `/api/admin/overview?view=audit${qs}`,
      );
      setAuditLogs(res.auditLogs);
      setTab("audit");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not load audit logs.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePrivacy = async (
    requestId: string,
    status: "in_progress" | "completed" | "rejected",
  ) => {
    setBusy(true);
    try {
      await apiRequest("/api/admin/overview", {
        method: "POST",
        csrfToken,
        body: { action: "handle_privacy_request", requestId, status },
      });
      await reloadOverview();
      pushToast(`Privacy request marked ${status}.`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update request.", "error");
    } finally {
      setBusy(false);
    }
  };

  const runRetentionPreview = async () => {
    setBusy(true);
    try {
      const res = await apiRequest<{ runId: string; candidateCount: number }>(
        "/api/admin/overview",
        {
          method: "POST",
          csrfToken,
          body: { action: "retention_run", jobKey: "abandoned_drafts", mode: "preview" },
        },
      );
      setPreviewRun(res);
      await reloadOverview();
      pushToast(`Retention preview found ${res.candidateCount} abandoned draft(s).`, "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Preview failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  const executeRetention = async () => {
    if (!previewRun) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ affectedCount: number }>("/api/admin/overview", {
        method: "POST",
        csrfToken,
        body: {
          action: "retention_run",
          jobKey: "abandoned_drafts",
          mode: "execute",
          previewRunId: previewRun.runId,
          confirmText: "EXECUTE",
        },
      });
      setExecuteModalOpen(false);
      setPreviewRun(null);
      await reloadOverview();
      pushToast(`Retention cleanup purged ${res.affectedCount} record(s).`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Execute failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 lg:flex-row lg:items-end">
        <div>
          <p className="lp-eyebrow">Compliance &amp; Observability</p>
          <h1 className="mt-1 !text-3xl">Reports, Privacy &amp; Activity Logs</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Platform statistics, DPDP export/deletion requests, retention cleanups, and audit logs.
          </p>
        </div>

        <div className="inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1">
          {(
            [
              ["summary", "Summary Report"],
              ["privacy", `Privacy (${data.privacyRequests.length})`],
              ["retention", "Retention"],
              ["audit", "Activity Logs"],
            ] as const
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                if (k === "audit") {
                  void loadAudit();
                } else {
                  setTab(k);
                }
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === k
                  ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </header>

      {tab === "summary" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Registered User Accounts", `${initialMetrics.totalUsers} (${initialMetrics.activeUsers} active)`],
            ["Registrations (Last 7 Days)", String(initialMetrics.newRegistrations7d)],
            ["Total Matrimonial Profiles", String(initialMetrics.totalProfiles)],
            ["Approved / Active Profiles", String(initialMetrics.approvedProfiles)],
            ["Pending Profile Approvals", String(initialMetrics.pendingProfileApprovals)],
            ["Rejected Profiles", String(initialMetrics.rejectedProfiles)],
            ["Pending Photo Moderation", String(initialMetrics.pendingPhotoModeration)],
            ["Open Event Enquiries", String(initialMetrics.openEventEnquiries)],
            ["Open Contact Messages", String(initialMetrics.openContactMessages)],
          ].map(([label, value]) => (
            <div key={label} className="lp-card p-5">
              <p className="text-xs uppercase tracking-wider text-[#69686A]">{label}</p>
              <p className="mt-2 font-display text-2xl font-semibold text-[#303039]">{value}</p>
            </div>
          ))}
        </div>
      ) : null}

      {tab === "privacy" ? (
        data.privacyRequests.length === 0 ? (
          <EmptyStateCard
            title="No privacy requests"
            description="Member export and deletion requests will appear here when submitted."
          />
        ) : (
          <section className="lp-card p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Member Privacy Requests
            </h2>
            <ul className="mt-4 space-y-2.5 text-xs">
              {data.privacyRequests.map((req) => (
                <li
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-3.5"
                >
                  <div>
                    <p className="font-semibold text-[#303039]">
                      {req.kind} · {formatIstDateTime(req.requestedAt)}
                    </p>
                    <div className="mt-1">
                      <StatusBadge label={req.status} />
                    </div>
                  </div>
                  {req.status === "requested" || req.status === "in_progress" ? (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePrivacy(req.id, "completed")}
                        className="rounded-full bg-[#2E7D4F] px-3.5 py-1.5 font-medium text-white"
                      >
                        Mark Completed
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handlePrivacy(req.id, "rejected")}
                        className="rounded-full border border-[#B43C3C]/40 px-3.5 py-1.5 font-medium text-[#B43C3C]"
                      >
                        Reject
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        )
      ) : null}

      {tab === "retention" ? (
        <section className="lp-card space-y-4 p-6 text-xs">
          <h2 className="font-display text-2xl font-semibold text-[#303039]">
            Retention Cleanup (Preview → Confirm)
          </h2>
          <p className="text-sm text-[#69686A]">
            Every purge job runs a mandatory Preview before execution so records are never deleted
            accidentally.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runRetentionPreview()}
              className="lp-btn-primary px-5 py-2.5 text-xs"
            >
              Preview Abandoned Drafts (90+ days)
            </button>
            {previewRun ? (
              <button
                type="button"
                onClick={() => setExecuteModalOpen(true)}
                className="rounded-full bg-[#B43C3C] px-5 py-2.5 text-xs font-medium text-white"
              >
                Execute Purge ({previewRun.candidateCount} candidates)
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {tab === "audit" ? (
        <div className="space-y-4">
          <form onSubmit={(e) => void loadAudit(e)} className="lp-card flex flex-wrap gap-3 p-4">
            <input
              type="search"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              placeholder="Filter by action prefix (e.g., admin., auth., ledger.)"
              className="lp-input max-w-md"
            />
            <button type="submit" disabled={busy} className="lp-btn-quiet px-4 py-2 text-xs">
              Filter Logs
            </button>
          </form>

          <div className="lp-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#E6E1D3] bg-[#F1EFE4] text-[#303039]">
                  <tr>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Time (IST)
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Action
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Actor / Entity
                    </th>
                    <th scope="col" className="px-4 py-3 font-semibold">
                      Outcome
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E1D3]">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-2.5 text-[#69686A]">{formatIstDateTime(log.at)}</td>
                      <td className="px-4 py-2.5 font-mono font-semibold text-[#303039]">
                        {log.action}
                      </td>
                      <td className="px-4 py-2.5 text-[#303039]">
                        {log.actorType} → {log.entityType}:{log.entityId.slice(0, 10)}
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge label={log.outcome} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      <ConfirmModal
        open={executeModalOpen}
        title="Execute Retention Purge?"
        description={`This will permanently delete ${previewRun?.candidateCount ?? 0} expired abandoned draft(s).`}
        confirmLabel="Execute Retention Purge"
        confirmTone="danger"
        requiredTypedWord="EXECUTE"
        isBusy={busy}
        onConfirm={() => void executeRetention()}
        onCancel={() => setExecuteModalOpen(false)}
      />
    </div>
  );
}
