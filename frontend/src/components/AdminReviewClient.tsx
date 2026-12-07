"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import type { ModerationReviewData } from "@/lib/contracts";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type ReviewData = ModerationReviewData;

export function AdminReviewClient({
  csrfToken,
  initialData,
}: {
  csrfToken: string;
  initialData: ReviewData;
}) {
  const { pushToast } = useAppShell();
  const [data, setData] = useState(initialData);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = async () => {
    const next = await apiRequest<ReviewData>("/api/admin/review");
    setData(next);
  };

  const moderate = async (
    kind: "photo" | "document",
    itemId: string,
    decision: "approved" | "rejected",
  ) => {
    setBusyId(itemId);
    try {
      await apiRequest("/api/admin/review", {
        method: "POST",
        csrfToken,
        body: {
          action: "moderate",
          kind,
          itemId,
          decision,
          rejectionReason: decision === "rejected" ? "Quality or guideline mismatch" : null,
        },
      });
      await refresh();
      pushToast(`${kind} ${decision}.`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not moderate item.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const resolveFlag = async (
    kind: "duplicate" | "risk",
    flagId: string,
    status: "dismissed" | "confirmed" | "resolved",
  ) => {
    setBusyId(flagId);
    try {
      await apiRequest("/api/admin/review", {
        method: "POST",
        csrfToken,
        body: { action: "resolve_flag", kind, flagId, status },
      });
      await refresh();
      pushToast("Flag updated.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update flag.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const isEmpty =
    data.pendingPhotos.length === 0 &&
    data.pendingDocuments.length === 0 &&
    data.openDuplicates.length === 0 &&
    data.openRisks.length === 0;

  return (
    <div className="space-y-6">
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <p className="lp-eyebrow">Content &amp; Safety</p>
        <h1 className="mt-1 !text-3xl">Moderation &amp; Risk Flags</h1>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Approve or reject Stage 2 photos and PDF biodata documents, and resolve duplicate or risk
          alerts.
        </p>
      </header>

      {isEmpty ? (
        <EmptyStateCard
          title="Moderation & flags queue is clear"
          description="No pending photos, PDF documents, duplicate flags, or risk alerts require attention."
        />
      ) : null}

      {data.pendingPhotos.length > 0 ? (
        <section className="lp-card space-y-4 p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
            Pending Photos
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.pendingPhotos.map((p) => (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-white p-3.5 text-xs"
              >
                <div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.previewUrl}
                    alt={`Pending photo for ${p.subjectName}`}
                    className="h-44 w-full rounded-lg object-cover"
                  />
                  <p className="mt-2.5 font-semibold text-[var(--ink-primary)]">{p.subjectName}</p>
                  <p className="mt-0.5 text-[var(--ink-muted)]">
                    {p.width}×{p.height} · {formatIstDateTime(p.createdAt)}
                  </p>
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void moderate("photo", p.id, "approved")}
                    className="lp-btn lp-btn-sm flex-1 !min-h-[34px] rounded-lg bg-[#2e7d4f] text-white hover:bg-[#256640] disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void moderate("photo", p.id, "rejected")}
                    className="lp-btn lp-btn-sm flex-1 !min-h-[34px] rounded-lg bg-[#b43c3c] text-white hover:bg-[#993030] disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {data.pendingDocuments.length > 0 ? (
        <section className="lp-card space-y-4 p-5 sm:p-6">
          <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
            Pending PDF Documents
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {data.pendingDocuments.map((d) => (
              <div
                key={d.id}
                className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-white p-4 text-xs"
              >
                <div>
                  <p className="font-semibold text-[var(--ink-primary)]">
                    {d.subjectName} · {d.kind} ({d.pageCount} page(s))
                  </p>
                  <p className="mt-0.5 text-[var(--ink-muted)]">AV status: {d.avStatus}</p>
                  <a
                    href={d.page1Url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-2 inline-block font-semibold text-[var(--accent-pink)] underline underline-offset-2"
                  >
                    Open sanitized page 1 preview
                  </a>
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => void moderate("document", d.id, "approved")}
                    className="lp-btn lp-btn-sm flex-1 !min-h-[34px] rounded-lg bg-[#2e7d4f] text-white hover:bg-[#256640]"
                  >
                    Approve PDF
                  </button>
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => void moderate("document", d.id, "rejected")}
                    className="lp-btn lp-btn-sm flex-1 !min-h-[34px] rounded-lg bg-[#b43c3c] text-white hover:bg-[#993030]"
                  >
                    Reject PDF
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {data.openDuplicates.length > 0 || data.openRisks.length > 0 ? (
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="lp-card p-5 sm:p-6">
            <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
              Duplicate Flags
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs">
              {data.openDuplicates.map((f) => (
                <li
                  key={f.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-white p-3.5"
                >
                  <div>
                    <p className="font-semibold text-[var(--ink-primary)]">{f.kind} duplicate</p>
                    <p className="mt-0.5 font-mono text-[var(--ink-muted)]">
                      {f.profileId.slice(0, 8)} ↔ {f.otherProfileId.slice(0, 8)}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={() => void resolveFlag("duplicate", f.id, "dismissed")}
                      className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[32px] !px-3 !text-xs"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={() => void resolveFlag("duplicate", f.id, "confirmed")}
                      className="lp-btn lp-btn-sm !min-h-[32px] rounded-lg bg-[#b43c3c] !px-3 !text-xs text-white hover:bg-[#993030]"
                    >
                      Confirm
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="lp-card p-5 sm:p-6">
            <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
              Risk Flags
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs">
              {data.openRisks.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-white p-3.5"
                >
                  <div>
                    <StatusBadge label={r.kind} />
                    <p className="mt-1 text-[var(--ink-secondary)]">{r.detail}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void resolveFlag("risk", r.id, "resolved")}
                    className="lp-btn lp-btn-primary lp-btn-sm !min-h-[32px] !px-3 !text-xs"
                  >
                    Resolve
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}
    </div>
  );
}
