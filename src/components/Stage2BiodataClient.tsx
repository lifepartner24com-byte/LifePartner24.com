"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock, ShieldCheck, Upload } from "lucide-react";
import type {
  getMemberProfileDetail,
  PublicLookupItem,
  VisibilityGroup,
  VisibilityLevel,
} from "@/server/dal";
import { apiRequest } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { BusyButtonContent, StatusBadge } from "./UiPrimitives";

type ProfileDetail = ReturnType<typeof getMemberProfileDetail>;

const VISIBILITY_LABELS: Array<{ key: VisibilityGroup; label: string }> = [
  { key: "religion", label: "Religion" },
  { key: "caste", label: "Caste / Denomination" },
  { key: "horoscope", label: "Horoscope & Birth Details" },
  { key: "income", label: "Annual Income" },
  { key: "family", label: "Family Details" },
  { key: "photos", label: "Photographs" },
  { key: "contact", label: "Contact Details" },
];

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
  const [fatherOccupation, setFatherOccupation] = useState(
    detail.biodata?.family?.fatherOccupation ?? "",
  );
  const [motherOccupation, setMotherOccupation] = useState(
    detail.biodata?.family?.motherOccupation ?? "",
  );
  const [nativePlace, setNativePlace] = useState(detail.biodata?.family?.nativePlace ?? "");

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

  const [visibility, setVisibility] = useState<Record<VisibilityGroup, VisibilityLevel>>(
    detail.visibility,
  );
  const [showcasePublic, setShowcasePublic] = useState(Boolean(detail.profile.showcasePublic));
  const [consents, setConsents] = useState<Record<string, boolean>>({
    cat_religion: Boolean(detail.consents.cat_religion),
    cat_caste: Boolean(detail.consents.cat_caste),
    cat_horoscope: Boolean(detail.consents.cat_horoscope),
    cat_income: Boolean(detail.consents.cat_income),
    cat_family: Boolean(detail.consents.cat_family),
    cat_photos: Boolean(detail.consents.cat_photos),
  });

  const [photoRights, setPhotoRights] = useState(false);
  const [uploadState, setUploadState] = useState<{ label: string; pct: number } | null>(null);
  const activeXhrRef = useRef<XMLHttpRequest | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saveBiodata = async (e: FormEvent, submitForReview: boolean) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const grantCategoryConsents = (
        ["cat_religion", "cat_caste", "cat_horoscope", "cat_income", "cat_family", "cat_photos"] as const
      ).filter((k) => consents[k]);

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
          designation,
          employer,
          annualIncome: annualIncome || null,
          gotra: gotra || null,
          nakshatra: nakshatra || null,
          rashi: rashi || null,
          churchDiocese: churchDiocese || null,
          family:
            fatherOccupation || motherOccupation || nativePlace
              ? { fatherOccupation, motherOccupation, nativePlace }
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
          visibility,
          showcasePublic,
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
    if (!photoRights) {
      setError("Please confirm the upload rights declaration checkbox before uploading files.");
      return;
    }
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
            Stage 2 Biodata & Privacy Controls
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold">
            {detail.profile.subjectName}
          </h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Ref: <span className="font-mono font-semibold">{detail.caseInfo?.refCode ?? "—"}</span>
          </p>
        </div>
        {detail.caseInfo?.state ? <StatusBadge label={detail.caseInfo.state} /> : null}
      </div>

      {detail.profile.identityLocked ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-xs text-[var(--ink-secondary)]">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
          <span>
            Name, gender, and date of birth are locked after verification call. To request an
            identity correction, open{" "}
            <a href="/account/privacy" className="font-semibold underline">
              Privacy & Data
            </a>
            .
          </span>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-danger)]/40 bg-red-500/10 p-4 text-sm text-[var(--status-danger)]"
        >
          {error}
        </div>
      ) : null}

      <form onSubmit={(e) => void saveBiodata(e, false)} className="space-y-6">
        {/* Category Consents (FR-050) */}
        <section className="rounded-2xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]/50 p-6">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <ShieldCheck className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <span>Sensitive Attribute Consent Controls (Required per Category Saved)</span>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-3 text-xs">
            {[
              { key: "cat_religion", label: "Religion preference" },
              { key: "cat_caste", label: "Caste / Denomination" },
              { key: "cat_horoscope", label: "Horoscope / Birth details" },
              { key: "cat_income", label: "Annual income" },
              { key: "cat_family", label: "Family details" },
              { key: "cat_photos", label: "Profile photos" },
            ].map((c) => (
              <label key={c.key} className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(consents[c.key])}
                  onChange={(e) => setConsents({ ...consents, [c.key]: e.target.checked })}
                  className="h-4 w-4 rounded"
                />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
        </section>

        {/* Biodata Core */}
        <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-2xl font-semibold">Personal & Lifestyle</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-medium">
              Height (cm)
              <input
                type="number"
                min={120}
                max={230}
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Diet
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="veg">Vegetarian</option>
                <option value="non_veg">Non-Vegetarian</option>
                <option value="eggetarian">Eggetarian</option>
                <option value="vegan">Vegan</option>
                <option value="jain">Jain</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              Mother Tongue
              <select
                value={motherTongueId}
                onChange={(e) => setMotherTongueId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                {(lookups.mother_tongue ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.labelEn}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Smoking
              <select
                value={smoke}
                onChange={(e) => setSmoke(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="no">No</option>
                <option value="occasionally">Occasionally</option>
                <option value="yes">Yes</option>
              </select>
            </label>
            <label className="block text-sm font-medium">
              Drinking
              <select
                value={drink}
                onChange={(e) => setDrink(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                <option value="no">No</option>
                <option value="occasionally">Occasionally</option>
                <option value="yes">Yes</option>
              </select>
            </label>
          </div>
        </section>

        {/* Career, Income & Horoscope / Faith */}
        <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <h2 className="font-display text-2xl font-semibold">Education, Career & Community Notes</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Full Display Name (for Biodata)
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Annual Income (requires Income consent)
              <input
                type="text"
                value={annualIncome}
                onChange={(e) => setAnnualIncome(e.target.value)}
                placeholder="e.g., 14 LPA"
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Education Summary
              <input
                type="text"
                value={educationSummary}
                onChange={(e) => setEducationSummary(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Occupation / Role
              <input
                type="text"
                value={occupationSummary}
                onChange={(e) => setOccupationSummary(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Designation
              <input
                type="text"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Employer
              <input
                type="text"
                value={employer}
                onChange={(e) => setEmployer(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 pt-2">
            <label className="block text-sm font-medium">
              Religion *
              <select
                value={religionId}
                onChange={(e) => {
                  setReligionId(e.target.value);
                  setCasteId("");
                  setDenominationId("");
                }}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              >
                {religions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.labelEn}
                  </option>
                ))}
              </select>
            </label>

            {profileCastes.length > 0 ? (
              <label className="block text-sm font-medium">
                Caste (Hindu)
                <select
                  value={casteId}
                  onChange={(e) => {
                    setCasteId(e.target.value);
                    setDenominationId("");
                  }}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">Select Hindu caste</option>
                  {profileCastes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.labelEn}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="block text-sm font-medium">
                Caste / Christian Denomination
                <select
                  value={denominationId}
                  disabled={profileDenominations.length === 0}
                  onChange={(e) => {
                    setDenominationId(e.target.value);
                    setCasteId("");
                  }}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                >
                  <option value="">
                    {profileDenominations.length > 0
                      ? "Select Christian denomination"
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
          </div>

          <label className="block text-sm font-medium">
            Other / Specific Community Details (optional)
            <input
              type="text"
              maxLength={120}
              value={communityOther}
              onChange={(e) => setCommunityOther(e.target.value)}
              placeholder={
                religionId === "rel_christian"
                  ? "Sub-denomination, church or parish (optional)"
                  : "Sub-caste or sect (optional)"
              }
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
            />
          </label>

          {religionId === "rel_hindu" ? (
            <div className="grid gap-4 sm:grid-cols-3 pt-2">
              <label className="block text-sm font-medium">
                Gotra (requires Horoscope consent)
                <input
                  type="text"
                  value={gotra}
                  onChange={(e) => setGotra(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-sm font-medium">
                Nakshatra
                <input
                  type="text"
                  value={nakshatra}
                  onChange={(e) => setNakshatra(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-sm font-medium">
                Rashi
                <input
                  type="text"
                  value={rashi}
                  onChange={(e) => setRashi(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </label>
            </div>
          ) : (
            <label className="block text-sm font-medium">
              Church / Parish / Diocese
              <input
                type="text"
                value={churchDiocese}
                onChange={(e) => setChurchDiocese(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
          )}

          <div className="grid gap-4 sm:grid-cols-3 pt-2">
            <label className="block text-sm font-medium">
              Father&apos;s Occupation
              <input
                type="text"
                value={fatherOccupation}
                onChange={(e) => setFatherOccupation(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Mother&apos;s Occupation
              <input
                type="text"
                value={motherOccupation}
                onChange={(e) => setMotherOccupation(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-sm font-medium">
              Native Place
              <input
                type="text"
                value={nativePlace}
                onChange={(e) => setNativePlace(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
          </div>
        </section>

        {/* Partner Preferences & Per-Field Visibility (FR-049) */}
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
            <h2 className="font-display text-2xl font-semibold">Partner Preferences</h2>
            <div className="grid grid-cols-2 gap-4">
              <label className="block text-sm font-medium">
                Preferred Min Age
                <input
                  type="number"
                  min={18}
                  max={85}
                  value={ageMin}
                  onChange={(e) => setAgeMin(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-sm font-medium">
                Preferred Max Age
                <input
                  type="number"
                  min={18}
                  max={85}
                  value={ageMax}
                  onChange={(e) => setAgeMax(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                />
              </label>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Preferred Religion
                <select
                  value={prefReligionId}
                  onChange={(e) => {
                    setPrefReligionId(e.target.value);
                    setPrefCasteId("");
                    setPrefDenominationId("");
                  }}
                  className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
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
                <label className="block text-sm font-medium">
                  Preferred Caste (Hindu)
                  <select
                    value={prefCasteId}
                    onChange={(e) => {
                      setPrefCasteId(e.target.value);
                      setPrefDenominationId("");
                    }}
                    className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
                  >
                    <option value="">Any Hindu Caste</option>
                    {prefCastes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.labelEn}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="block text-sm font-medium">
                  Preferred Caste / Denomination
                  <select
                    value={prefDenominationId}
                    disabled={prefDenominations.length === 0}
                    onChange={(e) => {
                      setPrefDenominationId(e.target.value);
                      setPrefCasteId("");
                    }}
                    className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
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
            <label className="block text-sm font-medium">
              Expectations Note
              <textarea
                rows={3}
                value={otherExpectations}
                onChange={(e) => setOtherExpectations(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div className="lp-card space-y-3 p-6">
            <h2 className="font-display text-2xl font-semibold">Visibility &amp; Featured Opt-In</h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              All fields default to Private (Admin Only) until you opt in to sharing after mutual consent.
            </p>
            <div className="space-y-2">
              {VISIBILITY_LABELS.map((item) => (
                <div key={item.key} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium">{item.label}</span>
                  <select
                    aria-label={`Visibility for ${item.label}`}
                    value={visibility[item.key]}
                    onChange={(e) =>
                      setVisibility({
                        ...visibility,
                        [item.key]: e.target.value as VisibilityLevel,
                      })
                    }
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--white)] px-2.5 py-1.5 text-xs"
                  >
                    <option value="staff_only">Private (Default)</option>
                    <option value="after_mutual_consent">After Mutual Consent</option>
                  </select>
                </div>
              ))}
            </div>

            <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]/50 p-3 text-xs text-[var(--ink-primary)]">
              <input
                type="checkbox"
                checked={showcasePublic}
                onChange={(e) => setShowcasePublic(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded"
              />
              <span>
                <strong>Showcase my profile publicly in Featured Matches</strong> (displays only
                first/display name, age, profession, city, and approved primary photo once your
                profile is active).
              </span>
            </label>
          </div>
        </section>

        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy}
            className="lp-btn lp-btn-secondary"
          >
            <BusyButtonContent busy={busy} idleLabel="Save Stage 2 Draft" />
          </button>

          {detail.caseInfo?.state === "Stage2Open" ? (
            <button
              type="button"
              disabled={busy}
              onClick={(e) => void saveBiodata(e, true)}
              className="lp-btn lp-btn-primary"
            >
              <BusyButtonContent busy={busy} idleLabel="Submit Biodata for Review" />
            </button>
          ) : null}
        </div>
      </form>

      {/* Media Uploads Section */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2">
          <Upload className="h-5 w-5 text-[var(--accent-gold-text)]" aria-hidden="true" />
          <h2 className="font-display text-2xl font-semibold">Photos & Biodata PDF</h2>
        </div>

        <label className="flex items-start gap-2 text-xs text-[var(--ink-secondary)]">
          <input
            type="checkbox"
            checked={photoRights}
            onChange={(e) => setPhotoRights(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded"
          />
          <span>
            I confirm these photographs/PDF documents belong to the profile subject and we consent
            to registration-desk review (EXIF location metadata is automatically stripped).
          </span>
        </label>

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
            <span className="block font-semibold text-sm">Upload Photograph (JPEG/PNG/WebP)</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => handleFileUpload("photo", e.target.files?.[0] ?? null)}
              className="mt-2 block w-full text-xs"
            />
          </label>
          <label className="block rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-xs">
            <span className="block font-semibold text-sm">Upload Biodata / Horoscope (PDF)</span>
            <input
              type="file"
              accept="application/pdf"
              onChange={(e) => handleFileUpload("document", e.target.files?.[0] ?? null)}
              className="mt-2 block w-full text-xs"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          {detail.photos.map((ph) => (
            <div
              key={ph.id}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs"
            >
              {/* Signed private photo route */}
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
      </section>
    </div>
  );
}
