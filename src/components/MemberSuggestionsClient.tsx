"use client";

import { useState } from "react";
import { Heart, X } from "lucide-react";
import { apiRequest, BRAND_CONTACT, formatHeightCm, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

export interface SuggestionCardItem {
  suggestionId: string;
  status: string;
  sentAt: number | null;
  summary: {
    ageYears: number;
    heightCm: number | null;
    communityLabel: string;
    educationLabel: string;
    occupationLabel: string;
    regionLabel: string;
  };
}

export function MemberSuggestionsClient({
  csrfToken,
  casesWithOpen,
  selectedCaseId,
  initialItems,
}: {
  csrfToken: string;
  casesWithOpen: Array<{ caseId: string; refCode: string; subjectName: string }>;
  selectedCaseId: string | null;
  initialItems: SuggestionCardItem[];
}) {
  const { pushToast } = useAppShell();
  const [items, setItems] = useState(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);

  const respond = async (suggestionId: string, interested: boolean) => {
    const previous = items;
    setBusyId(suggestionId);
    // Optimistic state update
    setItems((prev) =>
      interested
        ? prev.map((it) => (it.suggestionId === suggestionId ? { ...it, status: "interested" } : it))
        : prev.filter((it) => it.suggestionId !== suggestionId),
    );
    try {
      await apiRequest("/api/account/suggestions", {
        method: "POST",
        csrfToken,
        body: { suggestionId, interested },
      });
      pushToast(
        interested
          ? "Interest noted. Our desk will coordinate with the other party."
          : "Suggestion passed.",
        "success",
      );
    } catch (err) {
      setItems(previous);
      pushToast(err instanceof Error ? err.message : "Could not record response.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
          Curated Introductions
        </p>
        <h1 className="mt-1 font-display text-3xl font-semibold">Match Suggestions</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          To protect everyone&apos;s privacy, only non-identifying summaries are shown here. Contact
          details are shared on a call only after both sides explicitly consent.
        </p>

        {casesWithOpen.length > 1 ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {casesWithOpen.map((c) => (
              <a
                key={c.caseId}
                href={`/account/suggestions?caseId=${encodeURIComponent(c.caseId)}`}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold ${
                  c.caseId === selectedCaseId
                    ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]"
                    : "border-[var(--border-subtle)]"
                }`}
              >
                {c.subjectName} ({c.refCode})
              </a>
            ))}
          </div>
        ) : null}
      </header>

      {items.length === 0 ? (
        <EmptyStateCard
          title="No match suggestions pending"
          description="Once your profile is active and our matchmaker screens compatible families, approved summaries will appear here."
          actionHref="/account"
          actionLabel="Return to Dashboard"
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {items.map((item) => (
            <article
              key={item.suggestionId}
              className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    Sent {formatIstDateTime(item.sentAt)}
                  </span>
                  <StatusBadge label={item.status} />
                </div>

                <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Self-Declared Age</dt>
                    <dd className="font-semibold">{item.summary.ageYears} yrs</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Height</dt>
                    <dd className="font-semibold">{formatHeightCm(item.summary.heightCm)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Community</dt>
                    <dd className="font-semibold">{item.summary.communityLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Region</dt>
                    <dd className="font-semibold">{item.summary.regionLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Education</dt>
                    <dd className="font-semibold">{item.summary.educationLabel}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Occupation</dt>
                    <dd className="font-semibold">{item.summary.occupationLabel}</dd>
                  </div>
                </dl>
              </div>

              {item.status === "sent" ? (
                <div className="mt-5 flex gap-3 border-t border-[var(--border-subtle)] pt-4">
                  <button
                    type="button"
                    disabled={busyId === item.suggestionId}
                    onClick={() => void respond(item.suggestionId, true)}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] disabled:opacity-50"
                  >
                    <Heart className="h-3.5 w-3.5 text-[var(--accent-gold)]" aria-hidden="true" />
                    <span>Interested</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.suggestionId}
                    onClick={() => void respond(item.suggestionId, false)}
                    className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold hover:bg-[var(--bg-surface-subtle)] disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Not for us</span>
                  </button>
                </div>
              ) : (
                <p className="mt-5 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--ink-secondary)]">
                  Interest recorded. Our desk will reach out once the other family responds.
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      <p className="text-xs text-[var(--ink-muted)]">{BRAND_CONTACT.selfDeclaredAgeNotice}</p>
    </div>
  );
}
