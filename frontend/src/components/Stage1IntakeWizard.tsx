"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Save, Upload, X } from "lucide-react";
import type { PublicLookupItem } from "@/lib/contracts";
import { apiRequest, BRAND_CONTACT } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { BusyButtonContent } from "./UiPrimitives";

export interface UnifiedBiodataDraft {
  // Step 1 — Basics
  relationship: "self" | "son" | "daughter" | "brother" | "sister" | "friend" | "relative";
  subjectName: string;
  gender: "male" | "female";
  dobIso: string;
  maritalStatus: "never_married" | "divorced" | "widowed" | "awaiting_divorce" | "annulled";
  phone?: string;

  // Step 2 — Community, Location & Career
  religionId: string;
  casteId: string;
  denominationId: string;
  communityOther: string;
  stateId: string;
  cityId: string;
  educationSummary: string;
  occupationSummary: string;
  employer: string;
  annualIncome: string;
  preferredCallWindow: string;
  callLanguage: "en" | "te" | "hi";

  // Step 3 — Personal, Family & Horoscope
  heightCm: string;
  motherTongueId: string;
  diet: string;
  smoke: string;
  drink: string;
  hobbies: string;
  fatherName: string;
  fatherOccupation: string;
  motherName: string;
  motherOccupation: string;
  siblings: string;
  nativePlace: string;
  gotra: string;
  nakshatra: string;
  rashi: string;
  churchDiocese: string;

  // Step 4 — Partner Preferences & Declarations
  ageMin: string;
  ageMax: string;
  prefReligionId: string;
  prefCasteId: string;
  prefDenominationId: string;
  otherExpectations: string;
  subjectCannotConsent: boolean;
  declarationsAccepted: {
    authorised: boolean;
    adultKnows: boolean;
    privacyNotice: boolean;
    offsitePaymentUnderstood: boolean;
  };
}

const DEFAULT_DRAFT: UnifiedBiodataDraft = {
  relationship: "self",
  subjectName: "",
  gender: "female",
  dobIso: "",
  maritalStatus: "never_married",
  phone: "",

  religionId: "rel_hindu",
  casteId: "",
  denominationId: "",
  communityOther: "",
  stateId: "st_ts",
  cityId: "",
  educationSummary: "",
  occupationSummary: "",
  employer: "",
  annualIncome: "",
  preferredCallWindow: "10:00 AM - 1:00 PM IST",
  callLanguage: "en",

  heightCm: "165",
  motherTongueId: "lang_te",
  diet: "veg",
  smoke: "no",
  drink: "no",
  hobbies: "",
  fatherName: "",
  fatherOccupation: "",
  motherName: "",
  motherOccupation: "",
  siblings: "",
  nativePlace: "",
  gotra: "",
  nakshatra: "",
  rashi: "",
  churchDiocese: "",

  ageMin: "22",
  ageMax: "32",
  prefReligionId: "",
  prefCasteId: "",
  prefDenominationId: "",
  otherExpectations: "",
  subjectCannotConsent: false,
  declarationsAccepted: {
    authorised: false,
    adultKnows: false,
    privacyNotice: false,
    offsitePaymentUnderstood: false,
  },
};

export function Stage1IntakeWizard({
  csrfToken,
  lookups,
  initialDraft,
  needsPhone = false,
}: {
  csrfToken: string;
  lookups: Record<string, PublicLookupItem[]>;
  initialDraft: { draftId: string; step: number; data: Record<string, unknown> } | null;
  needsPhone?: boolean;
}) {
  const router = useRouter();
  const { pushToast } = useAppShell();
  const [step, setStep] = useState(
    initialDraft?.step && initialDraft.step >= 1 && initialDraft.step <= 4 ? initialDraft.step : 1,
  );
  const [draftId, setDraftId] = useState<string | null>(initialDraft?.draftId ?? null);
  const [form, setForm] = useState<UnifiedBiodataDraft>(() => ({
    ...DEFAULT_DRAFT,
    ...((initialDraft?.data as Partial<UnifiedBiodataDraft>) ?? {}),
    declarationsAccepted: {
      ...DEFAULT_DRAFT.declarationsAccepted,
      ...(((initialDraft?.data as Partial<UnifiedBiodataDraft>)?.declarationsAccepted) ?? {}),
    },
  }));
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Submitting...");
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const religions = lookups.religion ?? [];
  const castes = (lookups.caste ?? []).filter((c) => c.parentId === form.religionId);
  const denominations = (lookups.denomination ?? []).filter(
    (d) => d.parentId === form.religionId,
  );
  const prefCastes = (lookups.caste ?? []).filter((c) => c.parentId === form.prefReligionId);
  const prefDenominations = (lookups.denomination ?? []).filter(
    (d) => d.parentId === form.prefReligionId,
  );
  const states = lookups.state ?? [];
  const cities = (lookups.city ?? []).filter((c) => c.parentId === form.stateId);

  // Debounced draft autosave
  useEffect(() => {
    if (!form.subjectName.trim() && !form.dobIso) return;
    const handle = window.setTimeout(async () => {
      setSaveState("saving");
      try {
        const res = await apiRequest<{ draftId: string }>("/api/account/drafts", {
          method: "PUT",
          csrfToken,
          body: {
            draftId,
            step,
            data: form,
          },
        });
        setDraftId(res.draftId);
        setSaveState("saved");
      } catch {
        setSaveState("idle");
      }
    }, 900);
    return () => window.clearTimeout(handle);
  }, [form, step, draftId, csrfToken]);

  const uploadSingleFile = async (
    kind: "photo" | "document",
    profileId: string,
    file: File,
  ): Promise<void> => {
    const fd = new FormData();
    fd.set("profileId", profileId);
    fd.set("rightsDeclared", "true");
    if (kind === "document") fd.set("kind", "biodata_pdf");
    fd.set("file", file);
    const res = await fetch(kind === "photo" ? "/api/uploads/photo" : "/api/uploads/document", {
      method: "POST",
      credentials: "same-origin",
      headers: { "x-csrf-token": csrfToken },
      body: fd,
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || `Failed to upload ${file.name}`);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    setError(null);

    if (
      !form.declarationsAccepted.authorised ||
      !form.declarationsAccepted.adultKnows ||
      !form.declarationsAccepted.privacyNotice ||
      !form.declarationsAccepted.offsitePaymentUnderstood
    ) {
      setError("Please accept all required declarations to submit your biodata.");
      return;
    }

    submittingRef.current = true;
    setBusy(true);
    setBusyLabel("Submitting biodata...");
    try {
      const res = await apiRequest<{ profileId: string; refCode: string }>("/api/account/intake", {
        method: "POST",
        csrfToken,
        body: {
          draftId,
          relationship: form.relationship,
          subjectName: form.subjectName.trim(),
          gender: form.gender,
          dobIso: form.dobIso,
          maritalStatus: form.maritalStatus,
          religionId: form.religionId,
          casteId: form.casteId || null,
          denominationId: form.denominationId || null,
          communityOther: form.communityOther.trim() || null,
          stateId: form.stateId,
          cityId: form.cityId || null,
          educationSummary: form.educationSummary.trim() || null,
          occupationSummary: form.occupationSummary.trim() || null,
          heightCm: form.heightCm ? Number(form.heightCm) : null,
          motherTongueId: form.motherTongueId || null,
          diet: form.diet || null,
          smoke: form.smoke || null,
          drink: form.drink || null,
          employer: form.employer.trim() || null,
          annualIncome: form.annualIncome.trim() || null,
          hobbies: form.hobbies.trim() || null,
          gotra: form.gotra.trim() || null,
          nakshatra: form.nakshatra.trim() || null,
          rashi: form.rashi.trim() || null,
          churchDiocese: form.churchDiocese.trim() || null,
          family: {
            fatherName: form.fatherName.trim(),
            fatherOccupation: form.fatherOccupation.trim(),
            motherName: form.motherName.trim(),
            motherOccupation: form.motherOccupation.trim(),
            siblings: form.siblings.trim(),
            nativePlace: form.nativePlace.trim(),
          },
          preferences: {
            ageMin: Number(form.ageMin) || 22,
            ageMax: Number(form.ageMax) || 32,
            maritalStatuses: ["never_married"],
            religionIds: form.prefReligionId ? [form.prefReligionId] : [],
            casteIds: form.prefCasteId ? [form.prefCasteId] : [],
            denominationIds: form.prefDenominationId ? [form.prefDenominationId] : [],
            otherExpectations: form.otherExpectations.trim() || null,
          },
          preferredCallWindow: form.preferredCallWindow.trim() || null,
          callLanguage: form.callLanguage,
          subjectCannotConsent: form.subjectCannotConsent,
          ...(needsPhone && form.phone?.trim() ? { phone: form.phone.trim() } : {}),
          declarationsAccepted: form.declarationsAccepted,
        },
      });

      // Upload any selected photos & PDF right after profile creation
      const uploadErrors: string[] = [];
      if (photoFiles.length > 0 || pdfFile) {
        setBusyLabel("Uploading photos...");
        for (const f of photoFiles) {
          try {
            await uploadSingleFile("photo", res.profileId, f);
          } catch (uploadErr) {
            uploadErrors.push(
              `${f.name}: ${uploadErr instanceof Error ? uploadErr.message : "Upload failed"}`,
            );
          }
        }
        if (pdfFile) {
          try {
            await uploadSingleFile("document", res.profileId, pdfFile);
          } catch (uploadErr) {
            uploadErrors.push(
              `${pdfFile.name}: ${uploadErr instanceof Error ? uploadErr.message : "Upload failed"}`,
            );
          }
        }
      }

      setBusyLabel("Redirecting...");
      if (uploadErrors.length > 0) {
        pushToast(
          `Biodata submitted (${res.refCode}), but some files could not upload: ${uploadErrors[0]}. You can retry from Edit Biodata.`,
          "error",
        );
      } else {
        pushToast(`Biodata submitted (${res.refCode}). Our team will call you shortly.`, "success");
      }
      router.replace("/account/profiles/new");
      router.refresh();
    } catch (err) {
      submittingRef.current = false;
      setBusy(false);
      setBusyLabel("Submitting...");
      setError(err instanceof Error ? err.message : "Could not submit biodata.");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
      <div className="lp-card p-4 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="lp-eyebrow">Complete Your Biodata · Step {step} of 4</p>
            <h1 className="mt-0.5 font-display text-2xl font-semibold text-[#303039] sm:mt-1 sm:text-3xl">
              Biodata
            </h1>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[11px] text-[#69686A] sm:text-xs">
            <Save className="h-3.5 w-3.5 text-[#C6B16D]" aria-hidden="true" />
            {saveState === "saving"
              ? "Saving draft..."
              : saveState === "saved"
                ? "Draft saved"
                : "Auto-saves while typing"}
          </span>
        </div>

        <ol className="mt-4 grid grid-cols-2 gap-1.5 text-[11px] sm:mt-5 sm:grid-cols-4 sm:gap-2 sm:text-xs">
          {["1. Basics", "2. Community & Career", "3. Family & Horoscope", "4. Preferences & Submit"].map(
            (lbl, idx) => (
              <li
                key={lbl}
                className={`rounded-lg border px-2 py-1.5 text-center font-medium sm:px-3 sm:py-2 ${
                  step === idx + 1
                    ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                    : step > idx + 1
                      ? "border-[#C6B16D]/50 bg-[#F7F6ED] text-[#303039]"
                      : "border-[#E6E1D3] bg-[#F7F6ED] text-[#69686A]"
                }`}
              >
                {lbl}
              </li>
            ),
          )}
        </ol>
      </div>

      {error ? (
        <div role="alert" className="lp-alert-error">
          {error}
        </div>
      ) : null}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="lp-card space-y-4 p-4 sm:space-y-5 sm:p-8"
      >
        {/* STEP 1: BASICS */}
        {step === 1 ? (
          <div className="space-y-4">
            {needsPhone ? (
              <label className="lp-label block">
                Mobile Number (for Verification Call &amp; Updates) *
                <input
                  type="tel"
                  required
                  minLength={10}
                  maxLength={20}
                  placeholder="10-digit mobile number"
                  value={form.phone ?? ""}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="lp-input mt-1.5"
                />
              </label>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label block">
                Creating biodata for *
                <select
                  value={form.relationship}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      relationship: e.target.value as UnifiedBiodataDraft["relationship"],
                    })
                  }
                  className="lp-input mt-1.5"
                >
                  <option value="self">Myself</option>
                  <option value="son">Son</option>
                  <option value="daughter">Daughter</option>
                  <option value="brother">Brother</option>
                  <option value="sister">Sister</option>
                  <option value="relative">Relative</option>
                  <option value="friend">Friend</option>
                </select>
              </label>

              <label className="lp-label block">
                Gender *
                <select
                  value={form.gender}
                  onChange={(e) =>
                    setForm({ ...form, gender: e.target.value as "male" | "female" })
                  }
                  className="lp-input mt-1.5"
                >
                  <option value="female">Bride (Female, min age 18)</option>
                  <option value="male">Groom (Male, min age 21)</option>
                </select>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label block">
                Bride / Groom Full Name *
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.subjectName}
                  onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
                  className="lp-input mt-1.5"
                />
              </label>

              <label className="lp-label block">
                Date of Birth *
                <input
                  type="date"
                  required
                  value={form.dobIso}
                  aria-describedby="dob-age-hint"
                  onChange={(e) => setForm({ ...form, dobIso: e.target.value })}
                  className="lp-input mt-1.5"
                />
                <span id="dob-age-hint" className="mt-1 block text-xs text-[#69686A]">
                  Minimum self-declared age: {form.gender === "female" ? "18" : "21"} years.
                </span>
              </label>
            </div>

            <label className="lp-label block">
              Marital Status *
              <select
                value={form.maritalStatus}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maritalStatus: e.target.value as UnifiedBiodataDraft["maritalStatus"],
                  })
                }
                className="lp-input mt-1.5"
              >
                <option value="never_married">Never Married</option>
                <option value="divorced">Divorced</option>
                <option value="widowed">Widowed</option>
                <option value="awaiting_divorce">Awaiting Divorce</option>
                <option value="annulled">Annulled</option>
              </select>
            </label>

            <p className="text-xs text-[#69686A]">{BRAND_CONTACT.selfDeclaredAgeNotice}</p>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  if (needsPhone && (!form.phone || form.phone.replace(/\D/g, "").length < 10)) {
                    setError("Please enter a valid 10-digit mobile number to continue.");
                    return;
                  }
                  if (!form.subjectName.trim() || !form.dobIso) {
                    setError("Please enter full name and date of birth to continue.");
                    return;
                  }
                  const birth = new Date(`${form.dobIso}T00:00:00Z`);
                  const today = new Date();
                  let age = today.getUTCFullYear() - birth.getUTCFullYear();
                  const mDiff = today.getUTCMonth() - birth.getUTCMonth();
                  if (mDiff < 0 || (mDiff === 0 && today.getUTCDate() < birth.getUTCDate())) {
                    age -= 1;
                  }
                  const minAge = form.gender === "female" ? 18 : 21;
                  if (Number.isNaN(age) || age < minAge) {
                    setError(
                      `Self-declared age must be at least ${minAge} years for ${
                        form.gender === "female" ? "brides" : "grooms"
                      }.`,
                    );
                    return;
                  }
                  setError(null);
                  setStep(2);
                }}
                className="lp-btn-primary px-6 py-2.5 text-sm"
              >
                <span>Next Step</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {/* STEP 2: COMMUNITY, LOCATION & CAREER */}
        {step === 2 ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label block">
                Religion *
                <select
                  value={form.religionId}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      religionId: e.target.value,
                      casteId: "",
                      denominationId: "",
                    })
                  }
                  className="lp-input mt-1.5"
                >
                  {religions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.labelEn}
                    </option>
                  ))}
                </select>
              </label>

              {castes.length > 0 ? (
                <label className="lp-label block">
                  Caste (Hindu)
                  <select
                    value={form.casteId}
                    onChange={(e) =>
                      setForm({ ...form, casteId: e.target.value, denominationId: "" })
                    }
                    className="lp-input mt-1.5"
                  >
                    <option value="">Select Hindu caste</option>
                    {castes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.labelEn}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="lp-label block">
                  Christian Denomination
                  <select
                    value={form.denominationId}
                    disabled={denominations.length === 0}
                    onChange={(e) =>
                      setForm({ ...form, denominationId: e.target.value, casteId: "" })
                    }
                    className="lp-input mt-1.5"
                  >
                    <option value="">
                      {denominations.length > 0
                        ? "Select Christian denomination"
                        : "Select religion first"}
                    </option>
                    {denominations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.labelEn}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <label className="lp-label block">
              {form.casteId === "caste_other_hindu" || form.denominationId === "den_other_chr"
                ? "Specify Caste / Denomination Details"
                : "Other / Specific Community Details (optional)"}
              <input
                type="text"
                maxLength={120}
                value={form.communityOther}
                onChange={(e) => setForm({ ...form, communityOther: e.target.value })}
                placeholder={
                  form.religionId === "rel_christian"
                    ? "Sub-denomination, church or parish (optional)"
                    : "Sub-caste or sect (optional)"
                }
                className="lp-input mt-1.5"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label block">
                State *
                <select
                  value={form.stateId}
                  onChange={(e) => setForm({ ...form, stateId: e.target.value, cityId: "" })}
                  className="lp-input mt-1.5"
                >
                  {states.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.labelEn}
                    </option>
                  ))}
                </select>
              </label>

              <label className="lp-label block">
                City
                <select
                  value={form.cityId}
                  onChange={(e) => setForm({ ...form, cityId: e.target.value })}
                  className="lp-input mt-1.5"
                >
                  <option value="">Select city</option>
                  {cities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.labelEn}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label block">
                Education *
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={form.educationSummary}
                  onChange={(e) => setForm({ ...form, educationSummary: e.target.value })}
                  placeholder="e.g., B.Tech Computer Science"
                  className="lp-input mt-1.5"
                />
              </label>
              <label className="lp-label block">
                Occupation *
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={form.occupationSummary}
                  onChange={(e) => setForm({ ...form, occupationSummary: e.target.value })}
                  placeholder="e.g., Software Engineer"
                  className="lp-input mt-1.5"
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label block">
                Employer / Company (optional)
                <input
                  type="text"
                  maxLength={120}
                  value={form.employer}
                  onChange={(e) => setForm({ ...form, employer: e.target.value })}
                  placeholder="e.g., TCS / Self-employed"
                  className="lp-input mt-1.5"
                />
              </label>
              <label className="lp-label block">
                Annual Income (optional)
                <input
                  type="text"
                  maxLength={80}
                  value={form.annualIncome}
                  onChange={(e) => setForm({ ...form, annualIncome: e.target.value })}
                  placeholder="e.g., 14 LPA"
                  className="lp-input mt-1.5"
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="lp-label block">
                Preferred Call Window
                <input
                  type="text"
                  maxLength={120}
                  value={form.preferredCallWindow}
                  onChange={(e) => setForm({ ...form, preferredCallWindow: e.target.value })}
                  className="lp-input mt-1.5"
                />
              </label>
              <label className="lp-label block">
                Preferred Call Language
                <select
                  value={form.callLanguage}
                  onChange={(e) =>
                    setForm({ ...form, callLanguage: e.target.value as "en" | "te" | "hi" })
                  }
                  className="lp-input mt-1.5"
                >
                  <option value="en">English</option>
                  <option value="te">Telugu</option>
                  <option value="hi">Hindi</option>
                </select>
              </label>
            </div>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="lp-btn-quiet px-4 py-2 text-sm"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!form.educationSummary.trim() || !form.occupationSummary.trim()) {
                    setError("Please enter both Education and Occupation to continue.");
                    return;
                  }
                  setError(null);
                  setStep(3);
                }}
                className="lp-btn-primary px-6 py-2.5 text-sm"
              >
                <span>Next Step</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {/* STEP 3: PERSONAL, FAMILY & HOROSCOPE */}
        {step === 3 ? (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="lp-label block">
                Height (cm) *
                <input
                  type="number"
                  required
                  min={120}
                  max={230}
                  value={form.heightCm}
                  onChange={(e) => setForm({ ...form, heightCm: e.target.value })}
                  className="lp-input mt-1.5"
                />
              </label>
              <label className="lp-label block">
                Mother Tongue *
                <select
                  required
                  value={form.motherTongueId}
                  onChange={(e) => setForm({ ...form, motherTongueId: e.target.value })}
                  className="lp-input mt-1.5"
                >
                  {(lookups.mother_tongue ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.labelEn}
                    </option>
                  ))}
                </select>
              </label>
              <label className="lp-label block">
                Diet *
                <select
                  required
                  value={form.diet}
                  onChange={(e) => setForm({ ...form, diet: e.target.value })}
                  className="lp-input mt-1.5"
                >
                  <option value="veg">Vegetarian</option>
                  <option value="non_veg">Non-Vegetarian</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="vegan">Vegan</option>
                  <option value="jain">Jain</option>
                </select>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <label className="lp-label block">
                Smoking
                <select
                  value={form.smoke}
                  onChange={(e) => setForm({ ...form, smoke: e.target.value })}
                  className="lp-input mt-1.5"
                >
                  <option value="no">No</option>
                  <option value="occasionally">Occasionally</option>
                  <option value="yes">Yes</option>
                </select>
              </label>
              <label className="lp-label block">
                Drinking
                <select
                  value={form.drink}
                  onChange={(e) => setForm({ ...form, drink: e.target.value })}
                  className="lp-input mt-1.5"
                >
                  <option value="no">No</option>
                  <option value="occasionally">Occasionally</option>
                  <option value="yes">Yes</option>
                </select>
              </label>
              <label className="lp-label block">
                Hobbies (optional)
                <input
                  type="text"
                  maxLength={300}
                  value={form.hobbies}
                  onChange={(e) => setForm({ ...form, hobbies: e.target.value })}
                  placeholder="e.g., Reading, Travel"
                  className="lp-input mt-1.5"
                />
              </label>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4">
              <p className="text-xs font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase">
                Family Details
              </p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <label className="lp-label block">
                  Father&apos;s Name *
                  <input
                    type="text"
                    required
                    value={form.fatherName}
                    onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                    className="lp-input mt-1.5"
                  />
                </label>
                <label className="lp-label block">
                  Father&apos;s Occupation (optional)
                  <input
                    type="text"
                    value={form.fatherOccupation}
                    onChange={(e) => setForm({ ...form, fatherOccupation: e.target.value })}
                    className="lp-input mt-1.5"
                  />
                </label>
                <label className="lp-label block">
                  Mother&apos;s Name *
                  <input
                    type="text"
                    required
                    value={form.motherName}
                    onChange={(e) => setForm({ ...form, motherName: e.target.value })}
                    className="lp-input mt-1.5"
                  />
                </label>
                <label className="lp-label block">
                  Mother&apos;s Occupation (optional)
                  <input
                    type="text"
                    value={form.motherOccupation}
                    onChange={(e) => setForm({ ...form, motherOccupation: e.target.value })}
                    className="lp-input mt-1.5"
                  />
                </label>
                <label className="lp-label block">
                  Siblings (optional)
                  <input
                    type="text"
                    value={form.siblings}
                    onChange={(e) => setForm({ ...form, siblings: e.target.value })}
                    placeholder="e.g., 1 Sister (Married)"
                    className="lp-input mt-1.5"
                  />
                </label>
                <label className="lp-label block">
                  Native Place (optional)
                  <input
                    type="text"
                    value={form.nativePlace}
                    onChange={(e) => setForm({ ...form, nativePlace: e.target.value })}
                    className="lp-input mt-1.5"
                  />
                </label>
              </div>
            </div>

            {form.religionId === "rel_hindu" ? (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <p className="text-xs font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase">
                  Horoscope Details
                </p>
                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <label className="lp-label block">
                    Gotra *
                    <input
                      type="text"
                      required
                      value={form.gotra}
                      onChange={(e) => setForm({ ...form, gotra: e.target.value })}
                      className="lp-input mt-1.5"
                    />
                  </label>
                  <label className="lp-label block">
                    Nakshatra *
                    <input
                      type="text"
                      required
                      value={form.nakshatra}
                      onChange={(e) => setForm({ ...form, nakshatra: e.target.value })}
                      className="lp-input mt-1.5"
                    />
                  </label>
                  <label className="lp-label block">
                    Rashi *
                    <input
                      type="text"
                      required
                      value={form.rashi}
                      onChange={(e) => setForm({ ...form, rashi: e.target.value })}
                      className="lp-input mt-1.5"
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="border-t border-[var(--border-subtle)] pt-4">
                <label className="lp-label block">
                  Church / Parish / Diocese (optional)
                  <input
                    type="text"
                    value={form.churchDiocese}
                    onChange={(e) => setForm({ ...form, churchDiocese: e.target.value })}
                    className="lp-input mt-1.5"
                  />
                </label>
              </div>
            )}

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(2);
                }}
                className="lp-btn-quiet px-4 py-2 text-sm"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const missing: string[] = [];
                  const h = Number(form.heightCm);
                  if (!form.heightCm || Number.isNaN(h) || h < 120 || h > 230) {
                    missing.push("Height (120-230 cm)");
                  }
                  if (!form.motherTongueId) missing.push("Mother Tongue");
                  if (!form.diet) missing.push("Diet");
                  if (!form.fatherName.trim()) missing.push("Father's Name");
                  if (!form.motherName.trim()) missing.push("Mother's Name");
                  if (form.religionId === "rel_hindu") {
                    if (!form.gotra.trim()) missing.push("Gotra");
                    if (!form.nakshatra.trim()) missing.push("Nakshatra");
                    if (!form.rashi.trim()) missing.push("Rashi");
                  }
                  if (missing.length > 0) {
                    setError(`Please fill the required fields: ${missing.join(", ")}.`);
                    return;
                  }
                  setError(null);
                  setStep(4);
                }}
                className="lp-btn-primary px-6 py-2.5 text-sm"
              >
                <span>Next Step</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {/* STEP 4: PARTNER PREFERENCES, PHOTOS & SUBMIT */}
        {step === 4 ? (
          <div className="space-y-5">
            <div>
              <p className="text-xs font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase">
                Partner Preferences
              </p>
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="lp-label block">
                  Min Age
                  <input
                    type="number"
                    min={18}
                    max={85}
                    value={form.ageMin}
                    onChange={(e) => setForm({ ...form, ageMin: e.target.value })}
                    className="lp-input mt-1.5"
                  />
                </label>
                <label className="lp-label block">
                  Max Age
                  <input
                    type="number"
                    min={18}
                    max={85}
                    value={form.ageMax}
                    onChange={(e) => setForm({ ...form, ageMax: e.target.value })}
                    className="lp-input mt-1.5"
                  />
                </label>
                <label className="lp-label block">
                  Preferred Religion
                  <select
                    value={form.prefReligionId}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        prefReligionId: e.target.value,
                        prefCasteId: "",
                        prefDenominationId: "",
                      })
                    }
                    className="lp-input mt-1.5"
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
                  <label className="lp-label block">
                    Preferred Community
                    <select
                      value={form.prefCasteId}
                      onChange={(e) =>
                        setForm({ ...form, prefCasteId: e.target.value, prefDenominationId: "" })
                      }
                      className="lp-input mt-1.5"
                    >
                      <option value="">Any Community</option>
                      {prefCastes.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.labelEn}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="lp-label block">
                    Preferred Denomination
                    <select
                      value={form.prefDenominationId}
                      disabled={prefDenominations.length === 0}
                      onChange={(e) =>
                        setForm({ ...form, prefDenominationId: e.target.value, prefCasteId: "" })
                      }
                      className="lp-input mt-1.5"
                    >
                      <option value="">
                        {prefDenominations.length > 0 ? "Any Denomination" : "Select religion first"}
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

              <label className="lp-label mt-3 block">
                Expectations Note (optional)
                <textarea
                  rows={2}
                  value={form.otherExpectations}
                  onChange={(e) => setForm({ ...form, otherExpectations: e.target.value })}
                  placeholder="Any specific expectations for your life partner..."
                  className="lp-input mt-1.5"
                />
              </label>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
                <p className="text-xs font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase">
                  Photos &amp; Biodata PDF (Optional — can also add later)
                </p>
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
                  <span className="block font-semibold text-[var(--ink-primary)]">
                    Add Photographs (JPEG/PNG/WebP)
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                    multiple
                    onChange={(e) => {
                      const picked = Array.from(e.target.files ?? []);
                      setPhotoFiles((prev) => [...prev, ...picked].slice(0, 6));
                    }}
                    className="mt-2 block w-full text-xs"
                  />
                  {photoFiles.length > 0 ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {photoFiles.map((f, idx) => (
                        <span
                          key={`${f.name}-${idx}`}
                          className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] text-[var(--ink-primary)] ring-1 ring-[var(--border-subtle)]"
                        >
                          <span className="max-w-[120px] truncate">{f.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setPhotoFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label="Remove file"
                          >
                            <X className="h-3 w-3 text-[#b43c3c]" />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </label>

                <label className="block rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 text-xs">
                  <span className="block font-semibold text-[var(--ink-primary)]">
                    Biodata / Horoscope PDF (optional)
                  </span>
                  <input
                    type="file"
                    accept="application/pdf"
                    onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                    className="mt-2 block w-full text-xs"
                  />
                  {pdfFile ? (
                    <p className="mt-2 truncate text-[11px] font-medium text-[var(--ink-primary)]">
                      Selected: {pdfFile.name}
                    </p>
                  ) : null}
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-[#DED1A3] bg-[#F1EFE4] p-4 text-sm text-[#303039]">
              <p className="font-semibold">What Happens Next?</p>
              <p className="mt-1 text-xs leading-relaxed text-[#69686A]">
                After you submit your biodata, our Hyderabad verification desk will call your
                registered number to verify your details and share official fee &amp; payment
                instructions. Once payment is confirmed, your profile is verified and opened for
                matchmaking immediately.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#303039]">Required Declarations</p>
              <button
                type="button"
                onClick={() => {
                  const allSelected =
                    form.declarationsAccepted.authorised &&
                    form.declarationsAccepted.adultKnows &&
                    form.declarationsAccepted.privacyNotice &&
                    form.declarationsAccepted.offsitePaymentUnderstood;
                  const next = !allSelected;
                  setForm({
                    ...form,
                    declarationsAccepted: {
                      authorised: next,
                      adultKnows: next,
                      privacyNotice: next,
                      offsitePaymentUnderstood: next,
                    },
                  });
                }}
                className="lp-btn-quiet px-3 py-1 text-xs"
              >
                {form.declarationsAccepted.authorised &&
                form.declarationsAccepted.adultKnows &&
                form.declarationsAccepted.privacyNotice &&
                form.declarationsAccepted.offsitePaymentUnderstood
                  ? "Deselect All"
                  : "Select All"}
              </button>
            </div>

            {[
              {
                key: "authorised" as const,
                label:
                  "I am submitting accurate information for myself or with authorization from the person concerned.",
              },
              {
                key: "adultKnows" as const,
                label:
                  "The person concerned is of legal marriageable age (18+ female / 21+ male) and is aware of this submission.",
              },
              {
                key: "privacyNotice" as const,
                label:
                  "I have read the Privacy Notice and consent to phone verification before profile activation.",
              },
              {
                key: "offsitePaymentUnderstood" as const,
                label:
                  "I understand payment details are shared exclusively during the verification call and never collected online.",
              },
            ].map((item) => (
              <label key={item.key} className="flex items-start gap-2.5 text-sm text-[#303039]">
                <input
                  type="checkbox"
                  checked={form.declarationsAccepted[item.key]}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      declarationsAccepted: {
                        ...form.declarationsAccepted,
                        [item.key]: e.target.checked,
                      },
                    })
                  }
                  className="mt-1 h-4 w-4 rounded accent-[#ED3982]"
                />
                <span>{item.label}</span>
              </label>
            ))}

            <div className="flex justify-between pt-3">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(3);
                }}
                className="lp-btn-quiet px-4 py-2 text-sm"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="submit"
                disabled={busy}
                className="lp-btn-primary px-6 py-2.5 text-sm"
              >
                <BusyButtonContent
                  busy={busy}
                  idleLabel="Submit Biodata"
                  busyLabel={busyLabel}
                />
              </button>
            </div>
          </div>
        ) : null}
      </form>
    </div>
  );
}
