"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock, Upload, X } from "lucide-react";
import type { MemberProfileDetail, PublicLookupItem } from "@/lib/contracts";
import { apiRequest } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { BusyButtonContent, StatusBadge } from "./UiPrimitives";

type ProfileDetail = MemberProfileDetail;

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
  const [activeTab, setActiveTab] = useState<"details" | "preferences" | "media">("details");
  const [heightCm, setHeightCm] = useState(detail.profile.heightCm?.toString() ?? "165");
  const [diet, setDiet] = useState(detail.profile.diet ?? "veg");
  const [smoke, setSmoke] = useState(detail.profile.smoke ?? "no");
  const [drink, setDrink] = useState(detail.profile.drink ?? "no");
  const [motherTongueId, setMotherTongueId] = useState(detail.profile.motherTongueId ?? "lang_te");
  const [religionId, setReligionId] = useState(detail.profile.religionId ?? "rel_hindu");
  const [casteId, setCasteId] = useState(detail.profile.casteId ?? "");
  const [denominationId, setDenominationId] = useState(detail.profile.denominationId ?? "");
  const [communityOther, setCommunityOther] = useState(detail.profile.communityOther ?? "");
  const [educationSummary, setEducationSummary] = useState(detail.profile.educationSummary ?? "");
  const [occupationSummary, setOccupationSummary] = useState(detail.profile.occupationSummary ?? "");
  const [fullName, setFullName] = useState(detail.biodata?.fullName ?? detail.profile.subjectName);
  const [designation, setDesignation] = useState(detail.biodata?.designation ?? "");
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
  const [currentCity, setCurrentCity] = useState(detail.biodata?.currentCity ?? "");
  const [institution, setInstitution] = useState(detail.biodata?.institution ?? "");
  const [yearOfPassing, setYearOfPassing] = useState(detail.biodata?.yearOfPassing ?? "");
  const [workCity, setWorkCity] = useState(detail.biodata?.workCity ?? "");
  const [personality, setPersonality] = useState(detail.biodata?.family?.personality ?? "");
  const [lifestyle, setLifestyle] = useState(detail.biodata?.family?.lifestyle ?? "");
  const [hobbies, setHobbies] = useState(detail.biodata?.hobbies ?? "");
  const [familyValues, setFamilyValues] = useState(detail.biodata?.family?.familyValues ?? "");
  const [contactPerson, setContactPerson] = useState(
    detail.biodata?.family?.contactPerson ?? "Self",
  );
  const [familyContactPhone, setFamilyContactPhone] = useState(
    detail.biodata?.familyContactPhone ?? "",
  );
  const [contactEmail, setContactEmail] = useState(detail.biodata?.family?.contactEmail ?? "");

  const [computedAge] = useState<number | null>(() => {
    if (!detail.profile.dobIso) return null;
    const dob = new Date(detail.profile.dobIso);
    if (Number.isNaN(dob.getTime())) return null;
    const diff = Date.now() - dob.getTime();
    return Math.floor(diff / (365.25 * 24 * 60 * 60 * 1000));
  });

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

  const religions = lookups.religion ?? [];
  const profileCastes = (lookups.caste ?? []).filter((c) => c.parentId === religionId);
  const profileDenominations = (lookups.denomination ?? []).filter(
    (d) => d.parentId === religionId,
  );
  const prefCastes = (lookups.caste ?? []).filter((c) => c.parentId === prefReligionId);
  const prefDenominations = (lookups.denomination ?? []).filter(
    (d) => d.parentId === prefReligionId,
  );

  const [uploadState, setUploadState] = useState<{ label: string; pct: number } | null>(null);
  const activeXhrRef = useRef<XMLHttpRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestingUnlock, setRequestingUnlock] = useState(false);
  const [unlockRequested, setUnlockRequested] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletedPhotoIds, setDeletedPhotoIds] = useState<Set<string>>(() => new Set());
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);

  const isVerifiedLocked = [
    "Active",
    "MatchSuggested",
    "MemberInterested",
    "CounterpartyFlagged",
    "BothConsented",
    "MeetingScheduled",
  ].includes(detail.caseInfo?.state ?? "");

  const lockIfFilled = (initialVal: string | number | null | undefined) =>
    isVerifiedLocked &&
    initialVal !== null &&
    initialVal !== undefined &&
    String(initialVal).trim() !== "";

  const requestUnlock = async () => {
    setRequestingUnlock(true);
    try {
      await apiRequest(`/api/account/profiles/${detail.profile.id}/request-unlock`, {
        method: "POST",
        csrfToken,
        body: { reason: "Member requested to edit verified biodata fields" },
      });
      setUnlockRequested(true);
      pushToast("Edit unlock request sent to Admin.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not send request.", "error");
    } finally {
      setRequestingUnlock(false);
    }
  };

  const visiblePhotos = detail.photos.filter((ph) => !deletedPhotoIds.has(ph.id));

  const saveBiodata = async (e: FormEvent, submitForReview: boolean) => {
    e.preventDefault();
    setError(null);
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

      const res = await apiRequest<{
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
          casteId: casteId || null,
          denominationId: denominationId || null,
          communityOther: communityOther.trim() || null,
          educationSummary,
          occupationSummary,
          fullName,
          currentCity: currentCity || null,
          institution: institution || null,
          yearOfPassing: yearOfPassing || null,
          workCity: workCity || null,
          hobbies: hobbies || null,
          designation,
          employer,
          annualIncome: annualIncome || null,
          gotra: gotra || null,
          nakshatra: nakshatra || null,
          rashi: rashi || null,
          churchDiocese: churchDiocese || null,
          familyContactPhone: familyContactPhone || null,
          family:
            fatherName ||
            fatherOccupation ||
            motherName ||
            motherOccupation ||
            siblings ||
            nativePlace ||
            personality ||
            lifestyle ||
            familyValues ||
            contactPerson ||
            contactEmail
              ? {
                  fatherName,
                  fatherOccupation,
                  motherName,
                  motherOccupation,
                  siblings,
                  nativePlace,
                  personality,
                  lifestyle,
                  familyValues,
                  contactPerson,
                  contactEmail,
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
      pushToast(
        res.submittedToStage2Received
          ? "Stage 2 biodata submitted for registration review."
          : res.stagedForReview
            ? "Changes saved to pending review queue."
            : "Stage 2 biodata saved.",
        "success",
      );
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
          <p className="lp-eyebrow">Profile &amp; Biodata</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="!text-3xl">{detail.profile.subjectName}</h1>
            {detail.caseInfo?.state ? <StatusBadge label={detail.caseInfo.state} /> : null}
          </div>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Reference:{" "}
            <span className="font-mono font-semibold text-[var(--ink-primary)]">
              {detail.caseInfo?.refCode ?? "—"}
            </span>
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Profile sections"
          className="inline-flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1"
        >
          {(
            [
              ["details", "Details"],
              ["preferences", "Preferences"],
              ["media", `Photos (${visiblePhotos.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                activeTab === key
                  ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                  : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {isVerifiedLocked ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent-gold)]/50 bg-[var(--accent-gold-soft)]/50 px-4 py-3 text-xs text-[var(--ink-primary)]">
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <span>
              <strong>Verified fields are locked.</strong> Any field already filled and approved by
              Admin is locked; blank fields can still be completed and saved below.
            </span>
          </div>
          <button
            type="button"
            disabled={requestingUnlock || unlockRequested}
            onClick={() => void requestUnlock()}
            className="lp-btn lp-btn-secondary lp-btn-sm !min-h-[34px] !px-3 !text-xs"
          >
            {unlockRequested ? "Unlock Requested" : requestingUnlock ? "Sending..." : "Request Admin Unlock"}
          </button>
        </div>
      ) : detail.profile.identityLocked ? (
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

      {activeTab !== "media" ? (
        <form onSubmit={(e) => void saveBiodata(e, false)} className="space-y-6">
          {activeTab === "details" ? (
            <div className="space-y-4">
              <section className="lp-card space-y-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-semibold">Essential Details</h2>
                  <span className="text-xs text-[var(--ink-muted)]">
                    Fill the basics below — optional sections are tucked underneath
                  </span>
                </div>

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="lp-label">
                    Display Name
                    <input
                      type="text"
                      disabled={lockIfFilled(detail.biodata?.fullName)}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                    />
                  </label>
                  <label className="lp-label">
                    Height (cm)
                    <input
                      type="number"
                      min={120}
                      max={230}
                      disabled={lockIfFilled(detail.profile.heightCm)}
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                    />
                  </label>
                  <label className="lp-label">
                    Diet
                    <select
                      disabled={lockIfFilled(detail.profile.diet)}
                      value={diet}
                      onChange={(e) => setDiet(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                    >
                      <option value="veg">Vegetarian</option>
                      <option value="non_veg">Non-Vegetarian</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="vegan">Vegan</option>
                      <option value="jain">Jain</option>
                    </select>
                  </label>

                  <label className="lp-label">
                    Mother Tongue
                    <select
                      disabled={lockIfFilled(detail.profile.motherTongueId)}
                      value={motherTongueId}
                      onChange={(e) => setMotherTongueId(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                    >
                      {(lookups.mother_tongue ?? []).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.labelEn}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="lp-label">
                    Education
                    <input
                      type="text"
                      disabled={lockIfFilled(detail.profile.educationSummary)}
                      value={educationSummary}
                      onChange={(e) => setEducationSummary(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                    />
                  </label>
                  <label className="lp-label">
                    Occupation / Role
                    <input
                      type="text"
                      disabled={lockIfFilled(detail.profile.occupationSummary)}
                      value={occupationSummary}
                      onChange={(e) => setOccupationSummary(e.target.value)}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                    />
                  </label>

                  <label className="lp-label">
                    Religion *
                    <select
                      value={religionId}
                      onChange={(e) => {
                        setReligionId(e.target.value);
                        setCasteId("");
                        setDenominationId("");
                      }}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm"
                    >
                      {religions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.labelEn}
                        </option>
                      ))}
                    </select>
                  </label>

                  {profileCastes.length > 0 ? (
                    <label className="lp-label">
                      Hindu Community
                      <select
                        value={casteId}
                        onChange={(e) => {
                          setCasteId(e.target.value);
                          setDenominationId("");
                        }}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm"
                      >
                        <option value="">Select community</option>
                        {profileCastes.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.labelEn}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <label className="lp-label">
                      Christian Denomination
                      <select
                        value={denominationId}
                        disabled={profileDenominations.length === 0}
                        onChange={(e) => {
                          setDenominationId(e.target.value);
                          setCasteId("");
                        }}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm"
                      >
                        <option value="">
                          {profileDenominations.length > 0
                            ? "Select denomination"
                            : "Select religion first"}
                        </option>
                        {profileDenominations.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.labelEn}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  <label className="lp-label">
                    Current City
                    <input
                      type="text"
                      disabled={lockIfFilled(detail.biodata?.currentCity)}
                      value={currentCity}
                      onChange={(e) => setCurrentCity(e.target.value)}
                      placeholder="e.g., Hyderabad"
                      className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                    />
                  </label>
                  <label className="lp-label">
                    Age (from DOB {detail.profile.dobIso})
                    <input
                      type="text"
                      disabled
                      value={computedAge !== null ? `${computedAge} yrs` : "—"}
                      className="lp-input !min-h-[40px] !py-1.5 text-sm opacity-75"
                    />
                  </label>
                  <label className="lp-label">
                    Annual Income (optional)
                    <input
                      type="text"
                      disabled={lockIfFilled(detail.biodata?.annualIncome)}
                      value={annualIncome}
                      onChange={(e) => setAnnualIncome(e.target.value)}
                      placeholder="e.g., 14 LPA"
                      className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                    />
                  </label>
                </div>

                <details className="border-t border-[var(--border-subtle)] pt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-[var(--accent-gold-text)] select-none">
                    Education, Career &amp; Work City
                  </summary>
                  <div className="mt-3 grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                    <label className="lp-label">
                      College / University
                      <input
                        type="text"
                        disabled={lockIfFilled(detail.biodata?.institution)}
                        value={institution}
                        onChange={(e) => setInstitution(e.target.value)}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                      />
                    </label>
                    <label className="lp-label">
                      Year of Passing
                      <input
                        type="text"
                        disabled={lockIfFilled(detail.biodata?.yearOfPassing)}
                        value={yearOfPassing}
                        onChange={(e) => setYearOfPassing(e.target.value)}
                        placeholder="e.g., 2021"
                        className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                      />
                    </label>
                    <label className="lp-label">
                      Work City
                      <input
                        type="text"
                        disabled={lockIfFilled(detail.biodata?.workCity)}
                        value={workCity}
                        onChange={(e) => setWorkCity(e.target.value)}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                      />
                    </label>
                    <label className="lp-label">
                      Designation
                      <input
                        type="text"
                        disabled={lockIfFilled(detail.biodata?.designation)}
                        value={designation}
                        onChange={(e) => setDesignation(e.target.value)}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                      />
                    </label>
                    <label className="lp-label">
                      Employer / Company
                      <input
                        type="text"
                        disabled={lockIfFilled(detail.biodata?.employer)}
                        value={employer}
                        onChange={(e) => setEmployer(e.target.value)}
                        className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                      />
                    </label>
                    <label className="lp-label">
                      Other Community Details
                      <input
                        type="text"
                        maxLength={120}
                        value={communityOther}
                        onChange={(e) => setCommunityOther(e.target.value)}
                        placeholder={
                          religionId === "rel_christian"
                            ? "Church or parish (optional)"
                            : "Sub-community or sect (optional)"
                        }
                        className="lp-input !min-h-[40px] !py-1.5 text-sm"
                      />
                    </label>
                  </div>
                </details>

                <details className="border-t border-[var(--border-subtle)] pt-3">
                  <summary className="cursor-pointer text-xs font-semibold text-[var(--accent-gold-text)] select-none">
                    Family, About Me &amp; Contact Details
                  </summary>
                  <div className="mt-3 space-y-3.5">
                    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                      <label className="lp-label">
                        Father&apos;s Name
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.fatherName)}
                          value={fatherName}
                          onChange={(e) => setFatherName(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Father&apos;s Occupation
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.fatherOccupation)}
                          value={fatherOccupation}
                          onChange={(e) => setFatherOccupation(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Mother&apos;s Name
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.motherName)}
                          value={motherName}
                          onChange={(e) => setMotherName(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Mother&apos;s Occupation
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.motherOccupation)}
                          value={motherOccupation}
                          onChange={(e) => setMotherOccupation(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Siblings (count &amp; status)
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.siblings)}
                          value={siblings}
                          onChange={(e) => setSiblings(e.target.value)}
                          placeholder="e.g., 1 Sister (Married)"
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Native Place
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.nativePlace)}
                          value={nativePlace}
                          onChange={(e) => setNativePlace(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                    </div>

                    <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                      <label className="lp-label">
                        Personality
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.personality)}
                          value={personality}
                          onChange={(e) => setPersonality(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Lifestyle
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.lifestyle)}
                          value={lifestyle}
                          onChange={(e) => setLifestyle(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Hobbies
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.hobbies)}
                          value={hobbies}
                          onChange={(e) => setHobbies(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Family Values
                        <input
                          type="text"
                          disabled={lockIfFilled(detail.biodata?.family?.familyValues)}
                          value={familyValues}
                          onChange={(e) => setFamilyValues(e.target.value)}
                          placeholder="Traditional / Moderate"
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                    </div>

                    <div className="grid gap-3.5 sm:grid-cols-3">
                      <label className="lp-label">
                        Contact Person
                        <select
                          value={contactPerson}
                          onChange={(e) => setContactPerson(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm"
                        >
                          <option value="Self">Self</option>
                          <option value="Parent">Parent</option>
                        </select>
                      </label>
                      <label className="lp-label">
                        Phone / WhatsApp Number
                        <input
                          type="tel"
                          disabled={lockIfFilled(detail.biodata?.familyContactPhone)}
                          value={familyContactPhone}
                          onChange={(e) => setFamilyContactPhone(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                      <label className="lp-label">
                        Contact Email ID
                        <input
                          type="email"
                          disabled={lockIfFilled(detail.biodata?.family?.contactEmail)}
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm disabled:cursor-not-allowed disabled:bg-[var(--bg-surface-subtle)] disabled:opacity-75"
                        />
                      </label>
                    </div>

                    {religionId === "rel_hindu" ? (
                      <div className="grid gap-3.5 sm:grid-cols-3">
                        <label className="lp-label">
                          Gotra
                          <input
                            type="text"
                            value={gotra}
                            onChange={(e) => setGotra(e.target.value)}
                            className="lp-input !min-h-[40px] !py-1.5 text-sm"
                          />
                        </label>
                        <label className="lp-label">
                          Nakshatra
                          <input
                            type="text"
                            value={nakshatra}
                            onChange={(e) => setNakshatra(e.target.value)}
                            className="lp-input !min-h-[40px] !py-1.5 text-sm"
                          />
                        </label>
                        <label className="lp-label">
                          Rashi
                          <input
                            type="text"
                            value={rashi}
                            onChange={(e) => setRashi(e.target.value)}
                            className="lp-input !min-h-[40px] !py-1.5 text-sm"
                          />
                        </label>
                      </div>
                    ) : (
                      <label className="lp-label">
                        Church / Parish / Diocese
                        <input
                          type="text"
                          value={churchDiocese}
                          onChange={(e) => setChurchDiocese(e.target.value)}
                          className="lp-input !min-h-[40px] !py-1.5 text-sm"
                        />
                      </label>
                    )}

                    <div className="grid gap-3.5 sm:grid-cols-2">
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
                    </div>
                  </div>
                </details>
              </section>
            </div>
          ) : null}

          {activeTab === "preferences" ? (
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
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--border-subtle)] pt-4">
            <button type="submit" disabled={busy} className="lp-btn lp-btn-secondary lp-btn-sm">
              <BusyButtonContent
                busy={busy}
                idleLabel={isVerifiedLocked ? "Save Blank Fields" : "Save Draft"}
              />
            </button>

            {detail.caseInfo?.state === "Stage2Open" ? (
              <button
                type="button"
                disabled={busy}
                onClick={(e) => void saveBiodata(e, true)}
                className="lp-btn lp-btn-primary lp-btn-sm"
              >
                <BusyButtonContent busy={busy} idleLabel="Submit Biodata for Review" />
              </button>
            ) : null}
          </div>
        </form>
      ) : (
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
                accept="image/jpeg,image/png,image/webp"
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
              {visiblePhotos.map((ph) => (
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
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={ph.thumbUrl}
                    alt="Uploaded profile photo"
                    className="h-32 w-full rounded-lg object-cover"
                  />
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
      )}
    </div>
  );
}
