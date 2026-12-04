"use client";

import { useState } from "react";
import { Check, X } from "lucide-react";
import type { listModerationAndFlagsQueue } from "@/server/dal";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

type ReviewData = ReturnType<typeof listModerationAndFlagsQueue>;

export function DeskReviewClient({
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
    const next = await apiRequest<ReviewData>("/api/desk/review");
    setData(next);
  };

  const moderate = async (
    kind: "photo" | "document",
    itemId: string,
    decision: "approved" | "rejected",
  ) => {
    setBusyId(itemId);
    try {
      await apiRequest("/api/desk/review", {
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
      await apiRequest("/api/desk/review", {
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
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h1 className="font-display text-3xl font-semibold">Moderation & Risk Flags</h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Approve or reject Stage 2 photos/documents and triage duplicate or same-number alerts.
        </p>
      </header>

      {isEmpty ? (
        <EmptyStateCard
          title="Moderation & flags queue is clear"
          description="No pending photos, PDF documents, duplicate flags, or risk alerts require attention."
        />
      ) : null}

      {data.pendingPhotos.length > 0 ? (
        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-2xl font-semibold">Pending Photos</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.pendingPhotos.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={p.previewUrl}
                  alt={`Pending photo for ${p.subjectName}`}
                  className="h-40 w-full rounded-lg object-cover"
                />
                <p className="mt-2 font-semibold">{p.subjectName}</p>
                <p className="text-[var(--ink-muted)]">
                  {p.width}×{p.height} · {formatIstDateTime(p.createdAt)}
                </p>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void moderate("photo", p.id, "approved")}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--status-success)] px-3 py-1.5 font-semibold text-white"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => void moderate("photo", p.id, "rejected")}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-[var(--status-danger)] px-3 py-1.5 font-semibold text-white"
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
        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-2xl font-semibold">Pending PDF Documents (Rasterized)</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {data.pendingDocuments.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs"
              >
                <p className="font-semibold">
                  {d.subjectName} · {d.kind} ({d.pageCount} page(s))
                </p>
                <p className="text-[var(--ink-muted)]">AV status: {d.avStatus}</p>
                <a
                  href={d.page1Url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block font-semibold text-[var(--accent-gold-text)] underline"
                >
                  Open sanitized page 1 image
                </a>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => void moderate("document", d.id, "approved")}
                    className="rounded-lg bg-[var(--status-success)] px-3 py-1.5 font-semibold text-white"
                  >
                    Approve PDF
                  </button>
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => void moderate("document", d.id, "rejected")}
                    className="rounded-lg bg-[var(--status-danger)] px-3 py-1.5 font-semibold text-white"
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
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
            <h2 className="font-display text-xl font-semibold">Duplicate Flags</h2>
            <ul className="mt-3 space-y-2.5 text-xs">
              {data.openDuplicates.map((f) => (
                <li
                  key={f.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3"
                >
                  <div>
                    <p className="font-semibold">{f.kind} duplicate</p>
                    <p className="text-[var(--ink-muted)]">
                      {f.profileId.slice(0, 8)} ↔ {f.otherProfileId.slice(0, 8)}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={() => void resolveFlag("duplicate", f.id, "dismissed")}
                      className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 font-semibold"
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={busyId === f.id}
                      onClick={() => void resolveFlag("duplicate", f.id, "confirmed")}
                      className="rounded-lg bg-[var(--status-danger)] px-2.5 py-1 font-semibold text-white"
                    >
                      Confirm
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
            <h2 className="font-display text-xl font-semibold">Risk Flags</h2>
            <ul className="mt-3 space-y-2.5 text-xs">
              {data.openRisks.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3"
                >
                  <div>
                    <StatusBadge label={r.kind} />
                    <p className="mt-1 text-[var(--ink-secondary)]">{r.detail}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === r.id}
                    onClick={() => void resolveFlag("risk", r.id, "resolved")}
                    className="rounded-lg bg-[var(--ink-primary)] px-2.5 py-1 font-semibold text-[var(--bg-surface)]"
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
