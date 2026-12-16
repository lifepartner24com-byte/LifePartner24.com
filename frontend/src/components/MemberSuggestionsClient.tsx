"use client";

import { useMemo, useState } from "react";
import { Bookmark, Check, Clock, Eye, Heart, HeartHandshake, SlidersHorizontal, X } from "lucide-react";
import type {
  FindMatchesPayload,
  MemberMatchRequestItem,
  PublicLookupItem,
  PublicMatchProfileCard,
} from "@/lib/contracts";
import { apiRequest, formatHeightCm, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { PhotoLightbox, type LightboxImage } from "./PhotoLightbox";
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
  findMatches,
  lookups = {},
}: {
  csrfToken: string;
  casesWithOpen: Array<{ caseId: string; refCode: string; subjectName: string }>;
  selectedCaseId: string | null;
  initialItems: SuggestionCardItem[];
  findMatches: FindMatchesPayload;
  lookups?: Record<string, PublicLookupItem[]>;
}) {
  const { pushToast } = useAppShell();
  const [tab, setTab] = useState<"browse" | "shortlisted" | "views" | "incoming">(
    findMatches.incomingRequests.length > 0 ? "incoming" : "browse",
  );
  const [shortlistedIds, setShortlistedIds] = useState<Set<string>>(
    () => new Set(findMatches.shortlistedIds ?? []),
  );
  const [sentMap, setSentMap] = useState<Map<string, { actionType: string; status: string }>>(
    () =>
      new Map(
        findMatches.sentRequests.map((s) => [
          s.toProfileId,
          { actionType: s.actionType, status: s.status },
        ]),
      ),
  );
  const [incoming, setIncoming] = useState<MemberMatchRequestItem[]>(findMatches.incomingRequests);
  const [curatedItems, setCuratedItems] = useState(initialItems);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [viewProfile, setViewProfile] = useState<PublicMatchProfileCard | null>(null);
  const [lightbox, setLightbox] = useState<{ images: LightboxImage[]; index: number } | null>(null);

  const openProfilePhotos = (profile: PublicMatchProfileCard, startIdx = 0) => {
    const urls =
      profile.photoUrls && profile.photoUrls.length > 0
        ? profile.photoUrls
        : profile.photoUrl
          ? [profile.photoUrl]
          : [];
    if (urls.length === 0) return;
    setLightbox({
      images: urls.map((src, i) => ({
        src,
        alt: `${profile.displayName} photo ${i + 1}`,
        caption: `${profile.displayName} (${profile.refCode})`,
      })),
      index: startIdx,
    });
  };

  // Filters
  const [religionFilter, setReligionFilter] = useState("");
  const [casteFilter, setCasteFilter] = useState("");
  const [tongueFilter, setTongueFilter] = useState("");
  const [eduFilter, setEduFilter] = useState("");
  const [occFilter, setOccFilter] = useState("");
  const [maritalFilter, setMaritalFilter] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const religionOptions = useMemo(() => lookups.religion ?? [], [lookups.religion]);
  const selectedReligionId = useMemo(
    () => religionOptions.find((r) => r.labelEn === religionFilter)?.id ?? "",
    [religionOptions, religionFilter],
  );
  const casteOptions = useMemo(() => {
    const all = [...(lookups.caste ?? []), ...(lookups.denomination ?? [])];
    const filtered = selectedReligionId
      ? all.filter((item) => item.parentId === selectedReligionId)
      : all;
    const seen = new Set<string>();
    return filtered.filter((item) => {
      const key = item.labelEn.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [lookups.caste, lookups.denomination, selectedReligionId]);

  const activeFilterCount = [
    religionFilter,
    casteFilter,
    tongueFilter,
    eduFilter,
    occFilter,
    maritalFilter,
  ].filter(Boolean).length;

  const clearFilters = () => {
    setReligionFilter("");
    setCasteFilter("");
    setTongueFilter("");
    setEduFilter("");
    setOccFilter("");
    setMaritalFilter("");
  };

  const filteredProfiles = useMemo(() => {
    return findMatches.eligibleProfiles.filter((p) => {
      if (
        religionFilter &&
        (p.religionLabel ?? "").toLowerCase() !== religionFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        casteFilter &&
        !(p.casteLabel ?? "").toLowerCase().includes(casteFilter.toLowerCase())
      ) {
        return false;
      }
      if (
        tongueFilter &&
        !(p.motherTongueLabel ?? "").toLowerCase().includes(tongueFilter.toLowerCase())
      ) {
        return false;
      }
      if (eduFilter && !(p.educationSummary ?? "").toLowerCase().includes(eduFilter.toLowerCase())) {
        return false;
      }
      if (occFilter && !(p.occupationSummary ?? "").toLowerCase().includes(occFilter.toLowerCase())) {
        return false;
      }
      if (maritalFilter && p.maritalStatus !== maritalFilter) return false;
      return true;
    });
  }, [
    findMatches.eligibleProfiles,
    religionFilter,
    casteFilter,
    tongueFilter,
    eduFilter,
    occFilter,
    maritalFilter,
  ]);

  const sendMatchAction = async (targetProfileId: string, actionType: "like" | "accept") => {
    if (!selectedCaseId) return;
    setBusyId(targetProfileId);
    try {
      const res = await apiRequest<{ status: string }>("/api/account/find-matches", {
        method: "POST",
        csrfToken,
        body: { caseId: selectedCaseId, targetProfileId, actionType },
      });
      setSentMap((prev) => new Map(prev).set(targetProfileId, { actionType, status: res.status }));
      pushToast(
        res.status === "mutual_acceptance"
          ? "You have been matched! Our team will coordinate your meeting."
          : "Match request sent!",
        "success",
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not send request.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const toggleShortlist = async (targetProfileId: string) => {
    if (!selectedCaseId) return;
    setBusyId(targetProfileId);
    try {
      const res = await apiRequest<{ shortlisted: boolean }>("/api/account/find-matches/shortlist", {
        method: "POST",
        csrfToken,
        body: { caseId: selectedCaseId, targetProfileId },
      });
      setShortlistedIds((prev) => {
        const next = new Set(prev);
        if (res.shortlisted) next.add(targetProfileId);
        else next.delete(targetProfileId);
        return next;
      });
      pushToast(
        res.shortlisted ? "Added to Shortlisted Profiles." : "Removed from Shortlisted Profiles.",
        "success",
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update shortlist.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const openProfile = (p: PublicMatchProfileCard) => {
    setViewProfile(p);
    if (selectedCaseId) {
      void apiRequest("/api/account/find-matches/view", {
        method: "POST",
        csrfToken,
        body: { caseId: selectedCaseId, targetProfileId: p.profileId },
      }).catch(() => {});
    }
  };

  const shortlistedProfiles = useMemo(
    () => findMatches.eligibleProfiles.filter((p) => shortlistedIds.has(p.profileId)),
    [findMatches.eligibleProfiles, shortlistedIds],
  );
  const profileViews = findMatches.profileViews ?? [];

  const respondIncoming = async (requestId: string, decision: "accept" | "reject" | "pending") => {
    setBusyId(requestId);
    try {
      const res = await apiRequest<{ status: string; mutualAcceptance: boolean }>(
        "/api/account/find-matches/respond",
        {
          method: "POST",
          csrfToken,
          body: { requestId, decision },
        },
      );
      if (decision === "reject") {
        setIncoming((prev) => prev.filter((r) => r.requestId !== requestId));
        pushToast("Request closed.", "info");
      } else {
        setIncoming((prev) =>
          prev.map((r) => (r.requestId === requestId ? { ...r, status: res.status } : r)),
        );
        pushToast(
          res.mutualAcceptance
            ? "Mutual Acceptance recorded! Our office will schedule your visit."
            : "Kept pending.",
          "success",
        );
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update response.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const respondCurated = async (suggestionId: string, interested: boolean) => {
    setBusyId(suggestionId);
    try {
      await apiRequest("/api/account/suggestions", {
        method: "POST",
        csrfToken,
        body: { suggestionId, interested },
      });
      setCuratedItems((prev) =>
        interested
          ? prev.map((it) => (it.suggestionId === suggestionId ? { ...it, status: "interested" } : it))
          : prev.filter((it) => it.suggestionId !== suggestionId),
      );
      pushToast(interested ? "Interest noted." : "Suggestion passed.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not record response.", "error");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="flex flex-col justify-between gap-3 border-b border-[var(--border-subtle)] pb-4 sm:gap-4 sm:pb-5 lg:flex-row lg:items-end">
        <div className="min-w-0">
          <p className="lp-eyebrow">Matchmaking</p>
          <h1 className="mt-0.5 !text-2xl sm:mt-1 sm:!text-3xl">Find Matches</h1>
          <p className="mt-1 text-xs text-[var(--ink-secondary)] sm:text-sm">
            Browse approved profiles. Personal contact details stay hidden until mutual office visit.
          </p>
          {casesWithOpen.length > 1 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {casesWithOpen.map((c) => (
                <a
                  key={c.caseId}
                  href={`/account/suggestions?caseId=${encodeURIComponent(c.caseId)}`}
                  className={`rounded-lg border px-3 py-1 text-xs font-medium ${
                    c.caseId === selectedCaseId
                      ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]"
                      : "border-[var(--border-subtle)] bg-white"
                  }`}
                >
                  {c.subjectName} ({c.refCode})
                </a>
              ))}
            </div>
          ) : null}
        </div>

        <div className="grid w-full grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:inline-flex sm:w-auto sm:shrink-0 sm:items-center">
          <button
            type="button"
            onClick={() => setTab("browse")}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs font-medium transition ${
              tab === "browse"
                ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Browse ({filteredProfiles.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("shortlisted")}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs font-medium transition ${
              tab === "shortlisted"
                ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Shortlisted ({shortlistedProfiles.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("views")}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs font-medium transition ${
              tab === "views"
                ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Views ({profileViews.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("incoming")}
            className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-center text-xs font-medium transition ${
              tab === "incoming"
                ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            Requests ({incoming.length})
          </button>
        </div>
      </header>

      {!findMatches.isApproved ? (
        <EmptyStateCard
          title="Profile approval required to browse matches"
          description="Once your biodata is submitted and approved by Admin, eligible profiles will appear here."
          actionHref="/account"
          actionLabel="Back to Overview"
        />
      ) : tab === "browse" ? (
        <div className="space-y-4 sm:space-y-5">
          {/* Filter Button Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                aria-expanded={showFilters}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  showFilters || activeFilterCount > 0
                    ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--accent-gold)]"
                }`}
              >
                <SlidersHorizontal
                  className="h-3.5 w-3.5 text-[var(--accent-gold-text)]"
                  aria-hidden="true"
                />
                <span>Filters</span>
                {activeFilterCount > 0 ? (
                  <span className="rounded-full bg-[var(--accent-pink)] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {activeFilterCount}
                  </span>
                ) : null}
              </button>
              {activeFilterCount > 0 ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-xs font-medium text-[var(--accent-gold-text)] underline underline-offset-4 hover:text-[var(--ink-primary)]"
                >
                  Clear all
                </button>
              ) : null}
            </div>
            <p className="text-xs text-[var(--ink-muted)]">
              Showing {filteredProfiles.length} of {findMatches.eligibleProfiles.length} profiles
            </p>
          </div>

          {/* Collapsible Filter Panel */}
          {showFilters ? (
            <section className="lp-card grid grid-cols-1 gap-3 p-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-secondary)]">
                  Religion
                </span>
                <select
                  value={religionFilter}
                  onChange={(e) => {
                    setReligionFilter(e.target.value);
                    setCasteFilter("");
                  }}
                  aria-label="Religion filter"
                  className="lp-input !mt-0 !min-h-[38px] !py-1.5 text-xs"
                >
                  <option value="">All Religions</option>
                  {religionOptions.map((r) => (
                    <option key={r.id} value={r.labelEn}>
                      {r.labelEn}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-secondary)]">
                  Caste
                </span>
                <input
                  type="text"
                  list="find-matches-caste-options"
                  placeholder="e.g., Reddy, Kamma, Brahmin"
                  value={casteFilter}
                  onChange={(e) => setCasteFilter(e.target.value)}
                  aria-label="Caste filter"
                  className="lp-input !mt-0 !min-h-[38px] !py-1.5 text-xs"
                />
                <datalist id="find-matches-caste-options">
                  {casteOptions.map((c) => (
                    <option key={c.id} value={c.labelEn} />
                  ))}
                </datalist>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-secondary)]">
                  Mother Tongue
                </span>
                <input
                  type="text"
                  placeholder="e.g., Telugu, Hindi"
                  value={tongueFilter}
                  onChange={(e) => setTongueFilter(e.target.value)}
                  className="lp-input !mt-0 !min-h-[38px] !py-1.5 text-xs"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-secondary)]">
                  Education
                </span>
                <input
                  type="text"
                  placeholder="e.g., B.Tech, MBA"
                  value={eduFilter}
                  onChange={(e) => setEduFilter(e.target.value)}
                  className="lp-input !mt-0 !min-h-[38px] !py-1.5 text-xs"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-secondary)]">
                  Occupation
                </span>
                <input
                  type="text"
                  placeholder="e.g., Software, Doctor"
                  value={occFilter}
                  onChange={(e) => setOccFilter(e.target.value)}
                  className="lp-input !mt-0 !min-h-[38px] !py-1.5 text-xs"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-secondary)]">
                  Marital Status
                </span>
                <select
                  value={maritalFilter}
                  onChange={(e) => setMaritalFilter(e.target.value)}
                  aria-label="Marital status filter"
                  className="lp-input !mt-0 !min-h-[38px] !py-1.5 text-xs"
                >
                  <option value="">All</option>
                  <option value="never_married">Never Married</option>
                  <option value="divorced">Divorced</option>
                  <option value="widowed">Widowed</option>
                </select>
              </label>
            </section>
          ) : null}

          {filteredProfiles.length === 0 ? (
            <EmptyStateCard
              title="No matching profiles found"
              description="Try adjusting your religion, caste, mother tongue, education, occupation, or marital status filters."
            />
          ) : (
            <div className="grid gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
              {filteredProfiles.map((p) => {
                const sent = sentMap.get(p.profileId);
                return (
                  <article key={p.profileId} className="lp-card flex flex-col justify-between p-4 sm:p-5">
                    <div>
                      <div className="flex items-start gap-3">
                        {p.photoUrl ? (
                          <button
                            type="button"
                            onClick={() => openProfilePhotos(p, 0)}
                            aria-label={`View ${p.displayName}'s photo`}
                            className="shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-[var(--accent-gold-light)] focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)]"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={p.photoUrl}
                              alt={p.displayName}
                              className="h-14 w-14 object-cover object-top transition duration-200 hover:scale-105"
                            />
                          </button>
                        ) : (
                          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] font-display text-lg font-semibold text-[var(--accent-gold-text)]">
                            {p.displayName.slice(0, 1).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <h2 className="truncate font-display text-lg font-semibold text-[var(--ink-primary)]">
                              {p.displayName}
                            </h2>
                            <span className="font-mono text-[10px] text-[var(--accent-gold-text)]">
                              {p.refCode}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--ink-secondary)]">
                            {p.ageYears} yrs · {formatHeightCm(p.heightCm)} ·{" "}
                            <span className="capitalize">
                              {p.maritalStatus.replaceAll("_", " ")}
                            </span>
                          </p>
                          <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                            {[p.currentCity, p.motherTongueLabel].filter(Boolean).join(" · ") || "—"}
                          </p>
                        </div>
                      </div>

                      <div className="mt-3 space-y-1 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--ink-secondary)]">
                        <p className="truncate">
                          <span className="font-medium text-[var(--ink-primary)]">Education:</span>{" "}
                          {p.educationSummary ?? "—"}
                        </p>
                        <p className="truncate">
                          <span className="font-medium text-[var(--ink-primary)]">Occupation:</span>{" "}
                          {p.occupationSummary ?? "—"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3.5 flex items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                      <button
                        type="button"
                        onClick={() => openProfile(p)}
                        className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[34px] !px-3 !text-xs"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View</span>
                      </button>

                      <button
                        type="button"
                        disabled={busyId === p.profileId}
                        onClick={() => void toggleShortlist(p.profileId)}
                        title={shortlistedIds.has(p.profileId) ? "Remove shortlist" : "Shortlist"}
                        aria-label={
                          shortlistedIds.has(p.profileId)
                            ? "Remove from shortlisted profiles"
                            : "Shortlist profile"
                        }
                        className={`inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-xl border transition ${
                          shortlistedIds.has(p.profileId)
                            ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--accent-gold-text)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] hover:bg-[var(--bg-surface-subtle)]"
                        }`}
                      >
                        <Bookmark
                          className={`h-3.5 w-3.5 ${shortlistedIds.has(p.profileId) ? "fill-current" : ""}`}
                          aria-hidden="true"
                        />
                      </button>

                      {sent ? (
                        sent.status === "mutual_acceptance" ? (
                          <span className="ml-auto inline-flex items-center gap-1 rounded-lg bg-[#e8f5ee] px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-[#2e7d4f]">
                            <HeartHandshake className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>Matched</span>
                          </span>
                        ) : (
                          <span className="ml-auto inline-flex items-center gap-1 rounded-lg bg-[#fdf2f6] px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap text-[#d82c72]">
                            <Heart className="h-3.5 w-3.5 shrink-0 fill-current" aria-hidden="true" />
                            <span>{sent.status === "rejected" ? "Declined" : "Requested"}</span>
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === p.profileId}
                          onClick={() => void sendMatchAction(p.profileId, "like")}
                          className="lp-btn lp-btn-primary lp-btn-sm ml-auto !min-h-[34px] !px-3.5 !text-xs"
                        >
                          <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Like</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : tab === "shortlisted" ? (
        shortlistedProfiles.length === 0 ? (
          <EmptyStateCard
            title="No shortlisted profiles yet"
            description="Tap Shortlist on any profile in Browse to save it here for later review."
          />
        ) : (
          <div className="grid gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
            {shortlistedProfiles.map((p) => {
              const sent = sentMap.get(p.profileId);
              return (
                <article key={p.profileId} className="lp-card flex flex-col justify-between p-4 sm:p-5">
                  <div>
                    <div className="flex items-start gap-3">
                      {p.photoUrl ? (
                        <button
                          type="button"
                          onClick={() => openProfilePhotos(p, 0)}
                          aria-label={`View ${p.displayName}'s photo`}
                          className="shrink-0 cursor-zoom-in overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)]"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.photoUrl}
                            alt={p.displayName}
                            className="h-16 w-16 object-cover object-top transition duration-200 hover:scale-105"
                          />
                        </button>
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-xs font-semibold text-[var(--ink-muted)]">
                          No Photo
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="truncate font-display text-lg font-semibold text-[var(--ink-primary)]">
                            {p.displayName}
                          </h2>
                          <span className="shrink-0 font-mono text-[10px] text-[var(--ink-muted)]">
                            {p.refCode}
                          </span>
                        </div>
                        <p className="text-xs text-[var(--ink-secondary)]">
                          {p.ageYears} yrs · {formatHeightCm(p.heightCm)} ·{" "}
                          <span className="capitalize">{p.maritalStatus.replaceAll("_", " ")}</span>
                        </p>
                        <p className="mt-0.5 truncate text-xs text-[var(--ink-muted)]">
                          {[p.currentCity, p.motherTongueLabel].filter(Boolean).join(" · ") || "—"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 space-y-1 border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--ink-secondary)]">
                      <p className="truncate">
                        <span className="font-medium text-[var(--ink-primary)]">Education:</span>{" "}
                        {p.educationSummary ?? "—"}
                      </p>
                      <p className="truncate">
                        <span className="font-medium text-[var(--ink-primary)]">Occupation:</span>{" "}
                        {p.occupationSummary ?? "—"}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <button
                      type="button"
                      onClick={() => openProfile(p)}
                      className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[34px] !px-3 !text-xs"
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>View</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyId === p.profileId}
                      onClick={() => void toggleShortlist(p.profileId)}
                      className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[34px] !px-3 !text-xs"
                    >
                      <Bookmark className="h-3.5 w-3.5 fill-current text-[var(--accent-gold-text)]" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                    {sent ? (
                      <span className="ml-auto text-[11px] font-semibold text-[#d82c72]">
                        {sent.status === "mutual_acceptance" ? "Matched" : "Requested"}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === p.profileId}
                        onClick={() => void sendMatchAction(p.profileId, "like")}
                        className="lp-btn lp-btn-primary lp-btn-sm ml-auto !min-h-[34px] !px-3 !text-xs"
                      >
                        <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Like</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : tab === "views" ? (
        profileViews.length === 0 ? (
          <EmptyStateCard
            title="No profile views yet"
            description="When approved members view your profile in Find Matches, they will appear here."
          />
        ) : (
          <div className="grid gap-3 sm:gap-4 md:grid-cols-2 lg:grid-cols-3">
            {profileViews.map((v) => (
              <article key={v.viewerProfileId} className="lp-card flex flex-col justify-between p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  {v.profile.photoUrl ? (
                    <button
                      type="button"
                      onClick={() => openProfilePhotos(v.profile, 0)}
                      aria-label={`View ${v.profile.displayName}'s photo`}
                      className="shrink-0 cursor-zoom-in overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={v.profile.photoUrl}
                        alt={v.profile.displayName}
                        className="h-14 w-14 object-cover object-top transition duration-200 hover:scale-105"
                      />
                    </button>
                  ) : (
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface-subtle)] text-[11px] font-semibold text-[var(--ink-muted)]">
                      No Photo
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-display text-lg font-semibold text-[var(--ink-primary)]">
                      {v.profile.displayName}
                    </h2>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {v.profile.ageYears} yrs · {v.profile.currentCity ?? "—"}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      Viewed {formatIstDateTime(v.viewedAt)}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <button
                    type="button"
                    onClick={() => openProfile(v.profile)}
                    className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[34px] !px-3 !text-xs"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>View Profile</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      ) : incoming.length === 0 && curatedItems.length === 0 ? (
        <EmptyStateCard
          title="No incoming interest requests"
          description="When another member sends an interest and Admin forwards it, it will appear here."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {incoming.map((req) => (
            <article key={req.requestId} className="lp-card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-xl font-semibold text-[var(--ink-primary)]">
                      {req.otherProfile.displayName}
                    </h2>
                    <p className="text-xs text-[var(--ink-muted)]">
                      {req.otherProfile.refCode} · Sent {formatIstDateTime(req.createdAt)}
                    </p>
                  </div>
                  <StatusBadge label={req.status} />
                </div>

                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-[var(--ink-secondary)]">
                  <div>
                    <dt className="text-[var(--ink-muted)]">Age / Height</dt>
                    <dd className="font-medium text-[var(--ink-primary)]">
                      {req.otherProfile.ageYears} yrs · {formatHeightCm(req.otherProfile.heightCm)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">City</dt>
                    <dd className="font-medium text-[var(--ink-primary)]">
                      {req.otherProfile.currentCity ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Education</dt>
                    <dd className="font-medium text-[var(--ink-primary)]">
                      {req.otherProfile.educationSummary ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Occupation</dt>
                    <dd className="font-medium text-[var(--ink-primary)]">
                      {req.otherProfile.occupationSummary ?? "—"}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={() => setViewProfile(req.otherProfile)}
                  className="mt-3 text-xs font-semibold text-[var(--accent-gold-text)] underline underline-offset-2"
                >
                  View Full Biodata (Contact Info Hidden)
                </button>
              </div>

              {req.status === "mutual_acceptance" ? (
                <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-xs font-medium text-[#2e7d4f]">
                  Mutual Acceptance! Our office will contact both families to schedule an office visit.
                </p>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                  <button
                    type="button"
                    disabled={busyId === req.requestId}
                    onClick={() => void respondIncoming(req.requestId, "accept")}
                    className="lp-btn lp-btn-primary lp-btn-sm flex-1 !min-h-[36px] !text-xs"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Accept</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.requestId}
                    onClick={() => void respondIncoming(req.requestId, "pending")}
                    className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[36px] !text-xs"
                  >
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Keep Pending</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.requestId}
                    onClick={() => void respondIncoming(req.requestId, "reject")}
                    className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[36px] !text-xs text-[#b43c3c]"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                </div>
              )}
            </article>
          ))}

          {curatedItems.map((item) => (
            <article key={item.suggestionId} className="lp-card flex flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    Sent {formatIstDateTime(item.sentAt)}
                  </span>
                  <StatusBadge label={item.status} />
                </div>
                <p className="mt-2 text-sm font-semibold">
                  {item.summary.ageYears} yrs · {formatHeightCm(item.summary.heightCm)} ·{" "}
                  {item.summary.regionLabel}
                </p>
                <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                  {item.summary.educationLabel} · {item.summary.occupationLabel}
                </p>
              </div>
              {item.status === "sent" ? (
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === item.suggestionId}
                    onClick={() => void respondCurated(item.suggestionId, true)}
                    className="lp-btn lp-btn-primary lp-btn-sm flex-1"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId === item.suggestionId}
                    onClick={() => void respondCurated(item.suggestionId, false)}
                    className="lp-btn lp-btn-quiet lp-btn-sm flex-1"
                  >
                    Reject
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      {/* Profile Detail Modal (Contact Details Explicitly Hidden) */}
      {viewProfile ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Profile biodata preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="lp-card max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[var(--ink-primary)]">
                  {viewProfile.displayName}
                </h2>
                <p className="text-xs text-[var(--ink-muted)]">
                  {viewProfile.refCode} · {viewProfile.ageYears} yrs ·{" "}
                  {formatHeightCm(viewProfile.heightCm)} ·{" "}
                  <span className="capitalize">{viewProfile.maritalStatus.replaceAll("_", " ")}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewProfile(null)}
                aria-label="Close profile preview"
                className="lp-btn-quiet p-1.5"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {((viewProfile.photoUrls && viewProfile.photoUrls.length > 0) || viewProfile.photoUrl) ? (
              <div className="mt-4 flex flex-wrap gap-3">
                {(viewProfile.photoUrls && viewProfile.photoUrls.length > 0
                  ? viewProfile.photoUrls
                  : [viewProfile.photoUrl!]
                ).map((url, idx) => (
                  <button
                    key={`${viewProfile.profileId}-photo-${idx}`}
                    type="button"
                    onClick={() => openProfilePhotos(viewProfile, idx)}
                    aria-label={`Enlarge ${viewProfile.displayName} photo ${idx + 1}`}
                    className="cursor-zoom-in overflow-hidden rounded-xl border border-[var(--border-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`${viewProfile.displayName} photo ${idx + 1}`}
                      className="h-40 w-40 object-cover object-top transition duration-200 hover:scale-[1.03]"
                    />
                  </button>
                ))}
              </div>
            ) : null}

            <div className="mt-4 grid gap-4 text-xs sm:grid-cols-2">
              <div>
                <p className="font-semibold text-[var(--ink-primary)]">Personal &amp; Career</p>
                <ul className="mt-1.5 space-y-1 text-[var(--ink-secondary)]">
                  <li>Religion: {viewProfile.religionLabel ?? "—"}</li>
                  <li>Caste: {viewProfile.casteLabel ?? "—"}</li>
                  <li>City: {viewProfile.currentCity ?? "—"}</li>
                  <li>Mother Tongue: {viewProfile.motherTongueLabel ?? "—"}</li>
                  <li>Education: {viewProfile.educationSummary ?? "—"}</li>
                  <li>College: {viewProfile.college ?? "—"}</li>
                  <li>Occupation: {viewProfile.occupationSummary ?? "—"}</li>
                  <li>
                    Role / Employer:{" "}
                    {[viewProfile.designation, viewProfile.employer].filter(Boolean).join(" at ") ||
                      "—"}
                  </li>
                </ul>
              </div>
              <div>
                <p className="font-semibold text-[var(--ink-primary)]">Family &amp; About</p>
                <ul className="mt-1.5 space-y-1 text-[var(--ink-secondary)]">
                  <li>Father&apos;s Occupation: {viewProfile.fatherOccupation ?? "—"}</li>
                  <li>Mother&apos;s Occupation: {viewProfile.motherOccupation ?? "—"}</li>
                  <li>Siblings: {viewProfile.siblings ?? "—"}</li>
                  <li>Native Place: {viewProfile.nativePlace ?? "—"}</li>
                  <li>Hobbies: {viewProfile.hobbies ?? "—"}</li>
                  <li>Family Values: {viewProfile.familyValues ?? "—"}</li>
                </ul>
              </div>
            </div>

            <p className="mt-4 rounded-xl bg-[var(--bg-surface-subtle)] px-3.5 py-2.5 text-[11px] text-[var(--ink-muted)]">
              Personal contact details (mobile, WhatsApp, email) are hidden and shared only at the
              matrimonial office after mutual acceptance.
            </p>
          </div>
        </div>
      ) : null}

      <PhotoLightbox
        images={lightbox?.images ?? []}
        initialIndex={lightbox?.index ?? null}
        onClose={() => setLightbox(null)}
      />
    </div>
  );
}
