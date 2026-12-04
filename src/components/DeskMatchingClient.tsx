"use client";

import { useState } from "react";
import Link from "next/link";
import { Send } from "lucide-react";
import type { RankedCandidate } from "@/server/domain/matching";
import { apiRequest } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard } from "./UiPrimitives";

export function DeskMatchingClient({
  csrfToken,
  caseId,
  initialCandidates,
}: {
  csrfToken: string;
  caseId: string;
  initialCandidates: RankedCandidate[];
}) {
  const { pushToast } = useAppShell();
  const [candidates, setCandidates] = useState(initialCandidates);
  const [busyId, setBusyId] = useState<string | null>(null);

  const approve = async (candidateProfileId: string) => {
    setBusyId(candidateProfileId);
    try {
      await apiRequest(`/api/desk/matching/${encodeURIComponent(caseId)}`, {
        method: "POST",
        csrfToken,
        body: { candidateProfileId },
      });
      setCandidates((prev) => prev.filter((c) => c.candidateProfileId !== candidateProfileId));
      pushToast("Suggestion approved and sent to member inbox.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not approve match.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <div>
          <h1 className="font-display text-3xl font-semibold">Match Candidates</h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Deterministic two-way compatibility ranking (no third-party AI scoring).
          </p>
        </div>
        <Link
          href={`/desk/cases/${encodeURIComponent(caseId)}`}
          className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold"
        >
          Back to Case
        </Link>
      </header>

      {candidates.length === 0 ? (
        <EmptyStateCard
          title="No compatible candidates found"
          description="Either no opposite-gender active profiles meet both sides' strict filters, or all compatible pairs were already suggested."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {candidates.map((c) => (
            <article
              key={c.candidateProfileId}
              className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    Profile {c.candidateProfileId.slice(0, 10)}
                  </span>
                  <span className="rounded-full bg-[var(--accent-gold-soft)] px-3 py-0.5 text-xs font-bold text-[var(--accent-gold-text)]">
                    Score {c.mutualScore}/100
                  </span>
                </div>
                <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                  A→B {c.aToBScore} · B→A {c.bToAScore} · Age {c.breakdown.age} · Community{" "}
                  {c.breakdown.community} · Location {c.breakdown.location} · Education{" "}
                  {c.breakdown.education}
                </p>
              </div>
              <button
                type="button"
                disabled={busyId === c.candidateProfileId}
                onClick={() => void approve(c.candidateProfileId)}
                className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Approve & Send Suggestion (P26)</span>
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
