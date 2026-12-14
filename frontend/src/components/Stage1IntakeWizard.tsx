"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Save } from "lucide-react";
import type { PublicLookupItem } from "@/lib/contracts";
import { apiRequest, BRAND_CONTACT } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { BusyButtonContent } from "./UiPrimitives";

export interface Stage1DraftPayload {
  relationship: "self" | "son" | "daughter" | "brother" | "sister" | "friend" | "relative";
  subjectName: string;
  gender: "male" | "female";
  dobIso: string;
  maritalStatus: "never_married" | "divorced" | "widowed" | "awaiting_divorce" | "annulled";
  religionId: string;
  casteId: string;
  denominationId: string;
  communityOther: string;
  stateId: string;
  cityId: string;
  educationSummary: string;
  occupationSummary: string;
  preferredCallWindow: string;
  callLanguage: "en" | "te" | "hi";
  subjectCannotConsent: boolean;
  phone?: string;
  declarationsAccepted: {
    authorised: boolean;
    adultKnows: boolean;
    privacyNotice: boolean;
    offsitePaymentUnderstood: boolean;
  };
}

const DEFAULT_DRAFT: Stage1DraftPayload = {
  relationship: "self",
  subjectName: "",
  gender: "female",
  dobIso: "",
  maritalStatus: "never_married",
  religionId: "rel_hindu",
  casteId: "",
  denominationId: "",
  communityOther: "",
  stateId: "st_ts",
  cityId: "",
  educationSummary: "",
  occupationSummary: "",
  preferredCallWindow: "10:00 AM - 1:00 PM IST",
  callLanguage: "en",
  subjectCannotConsent: false,
  phone: "",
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
  const [step, setStep] = useState(initialDraft?.step ?? 1);
  const [draftId, setDraftId] = useState<string | null>(initialDraft?.draftId ?? null);
  const [form, setForm] = useState<Stage1DraftPayload>(() => ({
    ...DEFAULT_DRAFT,
    ...((initialDraft?.data as Partial<Stage1DraftPayload>) ?? {}),
    declarationsAccepted: {
      ...DEFAULT_DRAFT.declarationsAccepted,
      ...(((initialDraft?.data as Partial<Stage1DraftPayload>)?.declarationsAccepted) ?? {}),
    },
  }));
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const religions = lookups.religion ?? [];
  const castes = (lookups.caste ?? []).filter((c) => c.parentId === form.religionId);
  const denominations = (lookups.denomination ?? []).filter(
    (d) => d.parentId === form.religionId,
  );
  const states = lookups.state ?? [];
  const cities = (lookups.city ?? []).filter((c) => c.parentId === form.stateId);

  // Debounced Stage 1 draft autosave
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiRequest<{ refCode: string }>("/api/account/intake", {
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
          preferredCallWindow: form.preferredCallWindow.trim() || null,
          callLanguage: form.callLanguage,
          subjectCannotConsent: form.subjectCannotConsent,
          ...(needsPhone && form.phone?.trim() ? { phone: form.phone.trim() } : {}),
          declarationsAccepted: form.declarationsAccepted,
        },
      });
      pushToast(`Registration submitted (${res.refCode}).`, "success");
      router.push(`/thank-you?type=intake&ref=${encodeURIComponent(res.refCode)}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit registration.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
      <div className="lp-card p-4 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="lp-eyebrow">
              Stage 1 Registration · Step {step} of 3
            </p>
            <h1 className="mt-0.5 font-display text-2xl font-semibold text-[#303039] sm:mt-1 sm:text-3xl">
              Submit Profile Request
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

        <ol className="mt-4 grid grid-cols-3 gap-1.5 text-[11px] sm:mt-5 sm:gap-2 sm:text-xs">
          {["1. Basics", "2. Community", "3. Confirm"].map((lbl, idx) => (
            <li
              key={lbl}
              className={`rounded-lg border px-2 py-1.5 text-center font-medium sm:px-3 sm:py-2 ${
                step === idx + 1
                  ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                  : "border-[#E6E1D3] bg-[#F7F6ED] text-[#69686A]"
              }`}
            >
              {lbl}
            </li>
          ))}
        </ol>
      </div>

      {error ? (
        <div role="alert" className="lp-alert-error">
          {error}
        </div>
      ) : null}

      <form onSubmit={(e) => void handleSubmit(e)} className="lp-card space-y-4 p-4 sm:space-y-5 sm:p-8">
        {step === 1 ? (
          <div className="space-y-4">
            {needsPhone ? (
              <label className="lp-label block">
                Mobile Number (for Admin &amp; WhatsApp updates) *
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
                Submitting profile for *
                <select
                  value={form.relationship}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      relationship: e.target.value as Stage1DraftPayload["relationship"],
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
                    maritalStatus: e.target.value as Stage1DraftPayload["maritalStatus"],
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
                  if (!form.subjectName.trim() || !form.dobIso) {
                    setError("Please enter name and date of birth to continue.");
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
                  Caste / Christian Denomination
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
                    : "Sub-caste, sect or gotra (optional)"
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
                Education Summary *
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
                Occupation Summary *
                <input
                  type="text"
                  required
                  maxLength={180}
                  value={form.occupationSummary}
                  onChange={(e) => setForm({ ...form, occupationSummary: e.target.value })}
                  placeholder="e.g., Software Engineer in Hyderabad"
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
                onClick={() => setStep(1)}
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

        {step === 3 ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#DED1A3] bg-[#F1EFE4] p-4 text-sm text-[#303039]">
              <p className="font-semibold">How Verification &amp; Membership Fees Work</p>
              <p className="mt-1 text-xs leading-relaxed text-[#69686A]">
                Lifepartner24 does not collect online payments on this website. After you submit
                these details, our verification desk calls you to confirm your profile and shares
                official fee details during that first verification call.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#303039]">
                Required Declarations Before Verification Call
              </p>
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
                  "I understand payment details are shared exclusively during the first verification call and never through this website.",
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

            <label className="flex items-start gap-2.5 rounded-xl border border-[#E6E1D3] bg-[#F7F6ED] p-3 text-xs text-[#69686A]">
              <input
                type="checkbox"
                checked={form.subjectCannotConsent}
                onChange={(e) => setForm({ ...form, subjectCannotConsent: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded accent-[#ED3982]"
              />
              <span>
                The subject cannot personally speak or give consent (flags case for legal/guardianship
                review before activation).
              </span>
            </label>

            <div className="flex justify-between pt-3">
              <button
                type="button"
                onClick={() => setStep(2)}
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
                <BusyButtonContent busy={busy} idleLabel="Submit Request" busyLabel="Submitting..." />
              </button>
            </div>
          </div>
        ) : null}
      </form>
    </div>
  );
}
