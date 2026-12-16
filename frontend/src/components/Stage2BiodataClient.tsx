"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Clock, Lock, Pencil, Upload, X } from "lucide-react";
import type { MemberProfileDetail, PublicLookupItem } from "@/lib/contracts";
import { apiRequest } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { PhotoLightbox } from "./PhotoLightbox";
import { BusyButtonContent, StatusBadge } from "./UiPrimitives";

type ProfileDetail = MemberProfileDetail;

const VERIFIED_STATES = new Set([
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
]);

const DIET_LABELS: Record<string, string> = {
  veg: "Vegetarian",
  non_veg: "Non-Vegetarian",
  eggetarian: "Eggetarian",
  vegan: "Vegan",
  jain: "Jain",
};

function formatChoice(value: string | null | undefined): string {
  if (!value) return "—";
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function Stage2BiodataClient({
  csrfToken,
  detail,
  lookups,
}: {
  csrfToken: string;
  detail: ProfileDetail;
  lookups: Record<string, PublicLookupItem[]>;
}) {
  const router = useRouter();
  const { pushToast } = useAppShell();
  const isVerified = VERIFIED_STATES.has(detail.caseInfo?.state ?? "");
  const isClosed = detail.caseInfo?.state === "Closed";
  const [isEditing, setIsEditing] = useState(false);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [heightCm, setHeightCm] = useState(detail.profile.heightCm?.toString() ?? "165");
  const [diet, setDiet] = useState(detail.profile.diet ?? "veg");
  const [smoke, setSmoke] = useState(detail.profile.smoke ?? "no");
  const [drink, setDrink] = useState(detail.profile.drink ?? "no");
  const [motherTongueId, setMotherTongueId] = useState(detail.profile.motherTongueId ?? "lang_te");
  const [employer, setEmployer] = useState(detail.biodata?.employer ?? "");
  const [annualIncome, setAnnualIncome] = useState(detail.biodata?.annualIncome ?? "");
  const [gotra, setGotra] = useState(detail.biodata?.gotra ?? "");
  const [nakshatra, setNakshatra] = useState(detail.biodata?.nakshatra ?? "");
  const [rashi, setRashi] = useState(detail.biodata?.rashi ?? "");
  const [churchDiocese, setChurchDiocese] = useState(detail.biodata?.churchDiocese ?? "");
  const [fatherName, setFatherName] = useState(detail.biodata?.family?.fatherName ?? "");
  const [fatherOccupation, setFatherOccupation] = useState(
    detail.biodata?.family?.fatherOccupation ?? "",
  );
  const [motherName, setMotherName] = useState(detail.biodata?.family?.motherName ?? "");
  const [motherOccupation, setMotherOccupation] = useState(
    detail.biodata?.family?.motherOccupation ?? "",
  );
  const [siblings, setSiblings] = useState(detail.biodata?.family?.siblings ?? "");
  const [nativePlace, setNativePlace] = useState(detail.biodata?.family?.nativePlace ?? "");
  const [hobbies, setHobbies] = useState(detail.biodata?.hobbies ?? "");

  const [ageMin, setAgeMin] = useState(detail.preferences?.ageMin?.toString() ?? "22");
  const [ageMax, setAgeMax] = useState(detail.preferences?.ageMax?.toString() ?? "32");
  const [prefReligionId, setPrefReligionId] = useState(
    detail.preferences?.religionIds?.[0] ?? "",
  );
  const [prefCasteId, setPrefCasteId] = useState(detail.preferences?.casteIds?.[0] ?? "");
  const [prefDenominationId, setPrefDenominationId] = useState(
    detail.preferences?.denominationIds?.[0] ?? "",
  );
  const [otherExpectations, setOtherExpectations] = useState(
    detail.preferences?.otherExpectations ?? "",
  );

  const religionId = detail.profile.religionId ?? "rel_hindu";
  const religions = lookups.religion ?? [];
  const prefCastes = (lookups.caste ?? []).filter((c) => c.parentId === prefReligionId);
  const prefDenominations = (lookups.denomination ?? []).filter(
    (d) => d.parentId === prefReligionId,
  );

  const lookupLabel = (group: string, id: string | null | undefined) => {
    if (!id) return "—";
    return (lookups[group] ?? []).find((item) => item.id === id)?.labelEn ?? id;
  };

  const [computedAge] = useState<number | null>(() => {
    if (!detail.profile.dobIso) return null;
    const dob = new Date(detail.profile.dobIso);
    if (Number.isNaN(dob.getTime())) return null;
    const diff = Date.now() - dob.getTime();
    return Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
  });

  const [uploadState, setUploadState] = useState<{ label: string; pct: number } | null>(null);
  const activeXhrRef = useRef<XMLHttpRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletedPhotoIds, setDeletedPhotoIds] = useState<Set<string>>(() => new Set());
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);

  const visiblePhotos = detail.photos.filter((ph) => !deletedPhotoIds.has(ph.id));

  const saveBiodata = async (e: FormEvent, submitForReview: boolean) => {
    e.preventDefault();
    setError(null);

    const missing: string[] = [];
    if (!heightCm || Number(heightCm) < 120 || Number(heightCm) > 230) missing.push("Height (120-230 cm)");
    if (!diet) missing.push("Diet");
    if (!motherTongueId) missing.push("Mother Tongue");
    if (!fatherName.trim()) missing.push("Father's Name");
    if (!motherName.trim()) missing.push("Mother's Name");
    if (religionId === "rel_hindu") {
      if (!gotra.trim()) missing.push("Gotra");
      if (!nakshatra.trim()) missing.push("Nakshatra");
      if (!rashi.trim()) missing.push("Rashi");
    }
    if (missing.length > 0) {
      setError(`Please fill the required fields: ${missing.join(", ")}.`);
      return;
    }

    setBusy(true);
    try {
      const grantCategoryConsents = [
        "cat_religion",
        "cat_caste",
        "cat_horoscope",
        "cat_income",
        "cat_family",
        "cat_photos",
      ] as const;

      await apiRequest<{
        stagedForReview: boolean;
        submittedToStage2Received: boolean;
      }>(`/api/account/profiles/${detail.profile.id}/biodata`, {
        method: "PUT",
        csrfToken,
        body: {
          heightCm: heightCm ? Number(heightCm) : null,
          diet,
          smoke,
          drink,
          motherTongueId,
          religionId,
          casteId: detail.profile.casteId ?? null,
          denominationId: detail.profile.denominationId ?? null,
          communityOther: detail.profile.communityOther ?? null,
          educationSummary: detail.profile.educationSummary ?? null,
          occupationSummary: detail.profile.occupationSummary ?? null,
          fullName: detail.biodata?.fullName ?? detail.profile.subjectName,
          currentCity: detail.biodata?.currentCity ?? null,
          institution: detail.biodata?.institution ?? null,
          yearOfPassing: detail.biodata?.yearOfPassing ?? null,
          workCity: detail.biodata?.workCity ?? null,
          hobbies: hobbies || null,
          designation: detail.biodata?.designation ?? null,
          employer,
          annualIncome: annualIncome || null,
          gotra: gotra || null,
          nakshatra: nakshatra || null,
          rashi: rashi || null,
          churchDiocese: churchDiocese || null,
          familyContactPhone: detail.biodata?.familyContactPhone ?? null,
          family:
            fatherName ||
            fatherOccupation ||
            motherName ||
            motherOccupation ||
            siblings ||
            nativePlace
              ? {
                  fatherName,
                  fatherOccupation,
                  motherName,
                  motherOccupation,
                  siblings,
                  nativePlace,
                  personality: detail.biodata?.family?.personality ?? "",
                  lifestyle: detail.biodata?.family?.lifestyle ?? "",
                  familyValues: detail.biodata?.family?.familyValues ?? "",
                  contactPerson: detail.biodata?.family?.contactPerson ?? "Self",
                  contactEmail: detail.biodata?.family?.contactEmail ?? "",
                }
              : null,
          preferences: {
            ageMin: Number(ageMin),
            ageMax: Number(ageMax),
            maritalStatuses: detail.preferences?.maritalStatuses ?? ["never_married"],
            religionIds: prefReligionId ? [prefReligionId] : [],
            casteIds: prefCasteId ? [prefCasteId] : [],
            denominationIds: prefDenominationId ? [prefDenominationId] : [],
            otherExpectations: otherExpectations || null,
          },
          visibility: detail.visibility,
          showcasePublic: false,
          grantCategoryConsents,
          submitForReview,
          expectedCaseVersion: detail.caseInfo?.version,
        },
      });
      pushToast("Biodata saved.", "success");
      setIsEditing(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save biodata.");
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = (kind: "photo" | "document", file: File | null) => {
    if (!file) return;
    setError(null);
    setUploadState({ label: `Uploading ${file.name}`, pct: 0 });

    const fd = new FormData();
    fd.set("profileId", detail.profile.id);
    fd.set("rightsDeclared", "true");
    if (kind === "document") fd.set("kind", "biodata_pdf");
    fd.set("file", file);

    const xhr = new XMLHttpRequest();
    activeXhrRef.current = xhr;
    xhr.open("POST", kind === "photo" ? "/api/uploads/photo" : "/api/uploads/document");
    xhr.setRequestHeader("x-csrf-token", csrfToken);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        setUploadState({
          label: `Uploading ${file.name}`,
          pct: Math.round((ev.loaded / ev.total) * 100),
        });
      }
    };

    xhr.onload = () => {
      activeXhrRef.current = null;
      setUploadState(null);
      try {
        const data = JSON.parse(xhr.responseText || "{}") as { error?: string };
        if (xhr.status >= 200 && xhr.status < 300) {
          pushToast(
            `${kind === "photo" ? "Photo" : "PDF document"} uploaded and queued for review.`,
            "success",
          );
          router.refresh();
        } else {
          setError(data.error || "Upload failed");
        }
      } catch {
        setError("Upload failed");
      }
    };

    xhr.onerror = () => {
      activeXhrRef.current = null;
      setUploadState(null);
      setError("Network error during upload.");
    };

    xhr.onabort = () => {
      activeXhrRef.current = null;
      setUploadState(null);
    };

    xhr.send(fd);
  };

  const deletePhoto = async (photoId: string) => {
    setDeletingPhotoId(photoId);
    setError(null);
    try {
      await apiRequest(`/api/account/profiles/${detail.profile.id}/photos/${photoId}`, {
        method: "DELETE",
        csrfToken,
      });
      setDeletedPhotoIds((prev) => new Set(prev).add(photoId));
      pushToast("Photo removed from your profile.", "info");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove photo.");
    } finally {
      setDeletingPhotoId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--border-subtle)] pb-5 sm:flex-row sm:items-end">
        <div>
          <p className="lp-eyebrow">Biodata</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="!text-3xl">{detail.profile.subjectName}</h1>
            <StatusBadge
              label={
                isVerified
                  ? "Verified & Active"
                  : isClosed
                    ? detail.caseInfo?.closedOutcome || "Closed"
                    : "Pending Verification"
              }
            />
          </div>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Matrimony ID:{" "}
            <span className="font-mono font-semibold text-[var(--ink-primary)]">
              {detail.caseInfo?.refCode ?? "—"}
            </span>
          </p>
        </div>

        {!isClosed ? (
          <button
            type="button"
            onClick={() => setIsEditing((prev) => !prev)}
            className={`lp-btn lp-btn-sm ${isEditing ? "lp-btn-quiet" : "lp-btn-secondary"}`}
          >
            {isEditing ? (
              "Back to Biodata"
            ) : (
              <>
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit Biodata</span>
              </>
            )}
          </button>
        ) : null}
      </header>

      {!isVerified && !isClosed ? (
        <div className="flex items-start gap-3 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]/50 p-4 text-sm text-[var(--ink-primary)]">
          <Clock
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Pending Verification &amp; Payment</p>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--ink-secondary)]">
              Your biodata has been submitted. Our Hyderabad verification desk will call you
              shortly to confirm your details and share payment instructions. Once verified, your
              profile will open immediately for matchmaking.
            </p>
          </div>
        </div>
      ) : null}

      {detail.profile.identityLocked && isEditing ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-3 text-xs text-[var(--ink-secondary)]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
          <span>
            Name, gender, and date of birth are locked after verification call. To request an
            identity correction, please{" "}
            <a href="/contact" className="font-semibold underline">
              contact our desk
            </a>
            .
          </span>
        </div>
      ) : null}

      {error ? (
        <div role="alert" className="lp-alert-error">
          {error}
        </div>
      ) : null}

      {!isEditing ? (
        <div className="space-y-5">
          {visiblePhotos.length > 0 ? (
            <section className="lp-card space-y-3 p-5">
              <h2 className="font-display text-xl font-semibold">Photos</h2>
              <div className="grid gap-3 sm:grid-cols-3">
                {visiblePhotos.map((ph, idx) => (
                  <div
                    key={ph.id}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      aria-label={`View photo ${idx + 1} full size`}
                      className="block w-full cursor-zoom-in overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ph.thumbUrl}
                        alt="Profile photo"
                        className="aspect-square w-full rounded-lg object-cover object-top transition duration-200 hover:scale-[1.03]"
                      />
                    </button>
                    <div className="mt-2 flex items-center justify-between">
                      <StatusBadge label={ph.moderationStatus} />
                      <span className="text-[var(--ink-muted)]">
                        {ph.width}×{ph.height}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section className="lp-card space-y-4 p-5">
            <h2 className="font-display text-xl font-semibold">Basic &amp; Community Details</h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Full Name</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {detail.profile.subjectName}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Profile For</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {formatChoice(detail.profile.relationship)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Gender</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {formatChoice(detail.profile.gender)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Date of Birth &amp; Age</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {detail.profile.dobIso}
                  {computedAge !== null ? ` (${computedAge} yrs)` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Marital Status</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {formatChoice(detail.profile.maritalStatus)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Religion</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {lookupLabel("religion", detail.profile.religionId)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">
                  {religionId === "rel_hindu" ? "Caste / Community" : "Denomination"}
                </dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {religionId === "rel_hindu"
                    ? lookupLabel("caste", detail.profile.casteId)
                    : lookupLabel("denomination", detail.profile.denominationId)}
                </dd>
              </div>
              {detail.profile.communityOther ? (
                <div>
                  <dt className="text-xs text-[var(--ink-muted)]">Community Details</dt>
                  <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {detail.profile.communityOther}
                  </dd>
                </div>
              ) : null}
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Location</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {[
                    detail.profile.cityId ? lookupLabel("city", detail.profile.cityId) : null,
                    detail.profile.stateId ? lookupLabel("state", detail.profile.stateId) : null,
                  ]
                    .filter(Boolean)
                    .join(", ") || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Education</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {detail.profile.educationSummary || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Occupation</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {detail.profile.occupationSummary || "—"}
                </dd>
              </div>
            </dl>
          </section>

          <section className="lp-card space-y-4 p-5">
            <h2 className="font-display text-xl font-semibold">Personal &amp; Career Details</h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Height</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {heightCm ? `${heightCm} cm` : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Mother Tongue</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {lookupLabel("mother_tongue", motherTongueId)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Diet</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {DIET_LABELS[diet] ?? formatChoice(diet)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Employer / Company</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {employer || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Annual Income</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {annualIncome || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Smoking</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {formatChoice(smoke)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Drinking</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {formatChoice(drink)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Hobbies</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {hobbies || "—"}
                </dd>
              </div>
            </dl>
          </section>

          <section className="lp-card space-y-4 p-5">
            <h2 className="font-display text-xl font-semibold">
              Family &amp; {religionId === "rel_hindu" ? "Horoscope" : "Community"} Details
            </h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Father&apos;s Name</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {fatherName || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Father&apos;s Occupation</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {fatherOccupation || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Mother&apos;s Name</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {motherName || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Mother&apos;s Occupation</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {motherOccupation || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Siblings</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {siblings || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Native Place</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {nativePlace || "—"}
                </dd>
              </div>
              {religionId === "rel_hindu" ? (
                <>
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Gotra</dt>
                    <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                      {gotra || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Nakshatra</dt>
                    <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                      {nakshatra || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Rashi</dt>
                    <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                      {rashi || "—"}
                    </dd>
                  </div>
                </>
              ) : (
                <div>
                  <dt className="text-xs text-[var(--ink-muted)]">Church / Parish / Diocese</dt>
                  <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {churchDiocese || "—"}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <section className="lp-card space-y-4 p-5">
            <h2 className="font-display text-xl font-semibold">Partner Preferences</h2>
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Preferred Age</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {ageMin} – {ageMax} yrs
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Preferred Religion</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {prefReligionId ? lookupLabel("religion", prefReligionId) : "Any Religion"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[var(--ink-muted)]">Preferred Community</dt>
                <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                  {prefCasteId
                    ? lookupLabel("caste", prefCasteId)
                    : prefDenominationId
                      ? lookupLabel("denomination", prefDenominationId)
                      : "Any"}
                </dd>
              </div>
              {otherExpectations ? (
                <div className="sm:col-span-2 lg:col-span-3">
                  <dt className="text-xs text-[var(--ink-muted)]">Expectations Note</dt>
                  <dd className="mt-0.5 font-medium text-[var(--ink-primary)]">
                    {otherExpectations}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>
        </div>
      ) : (
        <form onSubmit={(e) => void saveBiodata(e, false)} className="space-y-5">
          <div className="space-y-5">
              <section className="lp-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-semibold">Personal &amp; Career Details</h2>
                  <span className="text-xs text-[var(--ink-muted)]">
                    Fields marked with * are required
                  </span>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="lp-label">
                    Height (cm) *
                    <input
                      type="number"
                      required
                      min={120}
                      max={230}
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                  <label className="lp-label">
                    Mother Tongue *
                    <select
                      required
                      value={motherTongueId}
                      onChange={(e) => setMotherTongueId(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    >
                      {(lookups.mother_tongue ?? []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.labelEn}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="lp-label">
                    Diet *
                    <select
                      required
                      value={diet}
                      onChange={(e) => setDiet(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="non_veg">Non-Vegetarian</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="vegan">Vegan</option>
                      <option value="jain">Jain</option>
                    </select>
                  </label>

                  <label className="lp-label">
                    Employer / Company
                    <input
                      type="text"
                      value={employer}
                      onChange={(e) => setEmployer(e.target.value)}
                      placeholder="e.g., TCS / Self-employed"
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                  <label className="lp-label">
                    Annual Income
                    <input
                      type="text"
                      value={annualIncome}
                      onChange={(e) => setAnnualIncome(e.target.value)}
                      placeholder="e.g., 14 LPA"
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>

                  <label className="lp-label">
                    Smoking
                    <select
                      value={smoke}
                      onChange={(e) => setSmoke(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    >
                      <option value="no">No</option>
                      <option value="occasionally">Occasionally</option>
                      <option value="yes">Yes</option>
                    </select>
                  </label>
                  <label className="lp-label">
                    Drinking
                    <select
                      value={drink}
                      onChange={(e) => setDrink(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    >
                      <option value="no">No</option>
                      <option value="occasionally">Occasionally</option>
                      <option value="yes">Yes</option>
                    </select>
                  </label>
                  <label className="lp-label">
                    Hobbies
                    <input
                      type="text"
                      value={hobbies}
                      onChange={(e) => setHobbies(e.target.value)}
                      placeholder="e.g., Reading, Travel, Music"
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                </div>
              </section>

              <section className="lp-card space-y-4 p-5">
                <h2 className="font-display text-xl font-semibold">
                  Family &amp; {religionId === "rel_hindu" ? "Horoscope" : "Community"} Details
                </h2>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="lp-label">
                    Father&apos;s Name *
                    <input
                      type="text"
                      required
                      value={fatherName}
                      onChange={(e) => setFatherName(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                  <label className="lp-label">
                    Father&apos;s Occupation
                    <input
                      type="text"
                      value={fatherOccupation}
                      onChange={(e) => setFatherOccupation(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                  <label className="lp-label">
                    Mother&apos;s Name *
                    <input
                      type="text"
                      required
                      value={motherName}
                      onChange={(e) => setMotherName(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                  <label className="lp-label">
                    Mother&apos;s Occupation
                    <input
                      type="text"
                      value={motherOccupation}
                      onChange={(e) => setMotherOccupation(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                  <label className="lp-label">
                    Siblings
                    <input
                      type="text"
                      value={siblings}
                      onChange={(e) => setSiblings(e.target.value)}
                      placeholder="e.g., 1 Sister (Married)"
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                  <label className="lp-label">
                    Native Place
                    <input
                      type="text"
                      value={nativePlace}
                      onChange={(e) => setNativePlace(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    />
                  </label>
                </div>

                {religionId === "rel_hindu" ? (
                  <div className="grid gap-3.5 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-3">
                    <label className="lp-label">
                      Gotra *
                      <input
                        type="text"
                        required
                        value={gotra}
                        onChange={(e) => setGotra(e.target.value)}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm"
                      />
                    </label>
                    <label className="lp-label">
                      Nakshatra *
                      <input
                        type="text"
                        required
                        value={nakshatra}
                        onChange={(e) => setNakshatra(e.target.value)}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm"
                      />
                    </label>
                    <label className="lp-label">
                      Rashi *
                      <input
                        type="text"
                        required
                        value={rashi}
                        onChange={(e) => setRashi(e.target.value)}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm"
                      />
                    </label>
                  </div>
                ) : (
                  <div className="border-t border-[var(--border-subtle)] pt-4">
                    <label className="lp-label">
                      Church / Parish / Diocese
                      <input
                        type="text"
                        value={churchDiocese}
                        onChange={(e) => setChurchDiocese(e.target.value)}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm"
                      />
                    </label>
                  </div>
                )}
              </section>
          </div>

          <section className="lp-card space-y-4 p-5 sm:p-6">
            <h2 className="font-display text-xl font-semibold">Partner Preferences</h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="lp-label">
                  Min Age
                  <input
                    type="number"
                    min={18}
                    max={85}
                    value={ageMin}
                    onChange={(e) => setAgeMin(e.target.value)}
                    className="lp-input"
                  />
                </label>
                <label className="lp-label">
                  Max Age
                  <input
                    type="number"
                    min={18}
                    max={85}
                    value={ageMax}
                    onChange={(e) => setAgeMax(e.target.value)}
                    className="lp-input"
                  />
                </label>
                <label className="lp-label">
                  Preferred Religion
                  <select
                    value={prefReligionId}
                    onChange={(e) => {
                      setPrefReligionId(e.target.value);
                      setPrefCasteId("");
                      setPrefDenominationId("");
                    }}
                    className="lp-input"
                  >
                    <option value="">Any Religion</option>
                    {religions.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.labelEn}
                      </option>
                    ))}
                  </select>
                </label>

                {prefCastes.length > 0 ? (
                  <label className="lp-label">
                    Preferred Hindu Community
                    <select
                      value={prefCasteId}
                      onChange={(e) => {
                        setPrefCasteId(e.target.value);
                        setPrefDenominationId("");
                      }}
                      className="lp-input"
                    >
                      <option value="">Any Hindu Community</option>
                      {prefCastes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.labelEn}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="lp-label">
                    Preferred Denomination
                    <select
                      value={prefDenominationId}
                      disabled={prefDenominations.length === 0}
                      onChange={(e) => {
                        setPrefDenominationId(e.target.value);
                        setPrefCasteId("");
                      }}
                      className="lp-input"
                    >
                      <option value="">
                        {prefDenominations.length > 0
                          ? "Any Christian Denomination"
                          : "Select religion first"}
                      </option>
                      {prefDenominations.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.labelEn}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>

            <label className="lp-label">
              Expectations Note
              <textarea
                rows={3}
                value={otherExpectations}
                onChange={(e) => setOtherExpectations(e.target.value)}
                className="lp-input"
              />
            </label>
          </section>

          <section className="lp-card space-y-4 p-5 sm:p-6">
            <div className="flex items-center gap-2">
              <Upload className="h-5 w-5 text-[var(--accent-gold-text)]" aria-hidden="true" />
              <h2 className="font-display text-xl font-semibold">Photos &amp; Biodata PDF</h2>
            </div>

            {uploadState ? (
              <div
                role="status"
                aria-live="polite"
                className="space-y-1.5 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]/50 p-3 text-xs"
              >
                <div className="flex items-center justify-between font-medium">
                  <span>
                    {uploadState.label} ({uploadState.pct}%)
                  </span>
                  <button
                    type="button"
                    onClick={() => activeXhrRef.current?.abort()}
                    className="font-semibold text-[var(--status-danger)] underline"
                  >
                    Cancel
                  </button>
                </div>
                <progress value={uploadState.pct} max={100} className="h-2 w-full rounded" />
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs">
                <span className="block text-sm font-semibold">Upload Photograph (JPEG/PNG/WebP)</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                  onChange={(e) => handleFileUpload("photo", e.target.files?.[0] ?? null)}
                  className="mt-2 block w-full text-xs"
                />
              </label>
              <label className="block rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs">
                <span className="block text-sm font-semibold">Upload Biodata / Horoscope (PDF)</span>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => handleFileUpload("document", e.target.files?.[0] ?? null)}
                  className="mt-2 block w-full text-xs"
                />
              </label>
            </div>

            {visiblePhotos.length > 0 ? (
              <div className="grid gap-3 sm:grid-cols-3">
                {visiblePhotos.map((ph, idx) => (
                  <div
                    key={ph.id}
                    className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
                  >
                    <button
                      type="button"
                      disabled={deletingPhotoId === ph.id}
                      onClick={() => void deletePhoto(ph.id)}
                      aria-label="Remove photo"
                      title="Remove photo"
                      className="absolute top-4 right-4 z-10 inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#19181f]/80 text-white shadow-sm transition hover:bg-[#b43c3c] disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightboxIdx(idx)}
                      aria-label={`View photo ${idx + 1} full size`}
                      className="block w-full cursor-zoom-in overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ph.thumbUrl}
                        alt="Uploaded profile photo"
                        className="aspect-square w-full rounded-lg object-cover object-top transition duration-200 hover:scale-[1.03]"
                      />
                    </button>
                    <div className="mt-2 flex items-center justify-between">
                      <StatusBadge label={ph.moderationStatus} />
                      <span>
                        {ph.width}×{ph.height}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-subtle)] pt-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => setIsEditing(false)}
              className="lp-btn lp-btn-quiet lp-btn-sm"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="lp-btn lp-btn-primary lp-btn-sm">
              <BusyButtonContent busy={busy} idleLabel="Save" busyLabel="Saving..." />
            </button>
          </div>
        </form>
      )}

      <PhotoLightbox
        images={visiblePhotos.map((ph, idx) => ({
          src: ph.thumbUrl,
          alt: `${detail.profile.subjectName} photo ${idx + 1}`,
          caption: `${ph.moderationStatus} · ${ph.width}×${ph.height}`,
        }))}
        initialIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
      />
    </div>
  );
}
