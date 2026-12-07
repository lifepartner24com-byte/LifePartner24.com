"use client";

import { useState } from "react";
import Link from "next/link";
import { Send } from "lucide-react";
import type { RankedCandidate } from "@/lib/contracts";
import { apiRequest } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard } from "./UiPrimitives";

export function AdminMatchingClient({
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
      await apiRequest(`/api/admin/matching/${encodeURIComponent(caseId)}`, {
        method: "POST",
        csrfToken,
        body: { candidateProfileId },
      });
      setCandidates((prev) => prev.filter((c) => c.candidateProfileId !== candidateProfileId));
      pushToast("Match suggestion approved and sent to member inbox.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not approve match.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="lp-eyebrow">Compatibility Ranking</p>
          <h1 className="mt-1 !text-3xl">Match Candidates</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Deterministic two-way compatibility scoring across verified profiles.
          </p>
        </div>
        <Link
          href={`/admin/cases/${encodeURIComponent(caseId)}`}
          className="lp-btn lp-btn-quiet lp-btn-sm shrink-0"
        >
          Back to Case
        </Link>
      </header>

      {candidates.length === 0 ? (
        <EmptyStateCard
          title="No compatible candidates found"
          description="Either no opposite-gender active profiles meet both sides' criteria, or all compatible pairs were already suggested."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {candidates.map((c) => (
            <article
              key={c.candidateProfileId}
              className="lp-card flex flex-col justify-between p-5"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className="font-mono text-xs font-medium text-[var(--ink-secondary)]">
                    Profile {c.candidateProfileId.slice(0, 10)}
                  </span>
                  <span className="rounded-lg border border-[var(--accent-gold-light)] bg-[var(--accent-gold-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-gold-text)] tabular-nums">
                    Score {c.mutualScore}/100
                  </span>
                </div>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                  A→B {c.aToBScore} · B→A {c.bToAScore} · Age {c.breakdown.age} · Community{" "}
                  {c.breakdown.community} · Location {c.breakdown.location} · Education{" "}
                  {c.breakdown.education}
                </p>
              </div>
              <button
                type="button"
                disabled={busyId === c.candidateProfileId}
                onClick={() => void approve(c.candidateProfileId)}
                className="lp-btn lp-btn-primary lp-btn-sm mt-4 w-full"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Approve &amp; Send Suggestion</span>
              </button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
