"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Save } from "lucide-react";
import type { PublicLookupItem } from "@/server/dal";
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
}: {
  csrfToken: string;
  lookups: Record<string, PublicLookupItem[]>;
  initialDraft: { draftId: string; step: number; data: Record<string, unknown> } | null;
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
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-gold-text)]">
              Stage 1 Registration · Step {step} of 3
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold">
              Submit Profile Request
            </h1>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
            <Save className="h-3.5 w-3.5" aria-hidden="true" />
            {saveState === "saving"
              ? "Saving encrypted draft..."
              : saveState === "saved"
                ? "Draft saved"
                : "Auto-saves while typing"}
          </span>
        </div>

        <ol className="mt-5 grid grid-cols-3 gap-2 text-xs">
          {["1. Identity Basics", "2. Community & Location", "3. Declarations"].map((lbl, idx) => (
            <li
              key={lbl}
              className={`rounded-xl border px-3 py-2 text-center font-semibold ${
                step === idx + 1
                  ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] text-[var(--ink-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-muted)]"
              }`}
            >
              {lbl}
            </li>
          ))}
        </ol>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-danger)]/40 bg-red-500/10 p-4 text-sm text-[var(--status-danger)]"
        >
          {error}
        </div>
      ) : null}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8"
      >
        {step === 1 ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Submitting profile for *
                <select
                  value={form.relationship}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      relationship: e.target.value as Stage1DraftPayload["relationship"],
                    })
                  }
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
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

              <label className="block text-sm font-medium">
                Gender *
                <select
                  value={form.gender}
                  onChange={(e) =>
                    setForm({ ...form, gender: e.target.value as "male" | "female" })
                  }
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                >
                  <option value="female">Bride (Female, min age 18)</option>
                  <option value="male">Groom (Male, min age 21)</option>
                </select>
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Bride / Groom Full Name *
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={form.subjectName}
                  onChange={(e) => setForm({ ...form, subjectName: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </label>

              <label className="block text-sm font-medium">
                Date of Birth *
                <input
                  type="date"
                  required
                  value={form.dobIso}
                  aria-describedby="dob-age-hint"
                  onChange={(e) => setForm({ ...form, dobIso: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
                <span id="dob-age-hint" className="mt-1 block text-xs text-[var(--ink-muted)]">
                  Minimum self-declared age: {form.gender === "female" ? "18" : "21"} years.
                </span>
              </label>
            </div>

            <label className="block text-sm font-medium">
              Marital Status *
              <select
                value={form.maritalStatus}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maritalStatus: e.target.value as Stage1DraftPayload["maritalStatus"],
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
              >
                <option value="never_married">Never Married</option>
                <option value="divorced">Divorced</option>
                <option value="widowed">Widowed</option>
                <option value="awaiting_divorce">Awaiting Divorce</option>
                <option value="annulled">Annulled</option>
              </select>
            </label>

            <p className="text-xs text-[var(--ink-muted)]">{BRAND_CONTACT.selfDeclaredAgeNotice}</p>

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
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-sm font-semibold text-[var(--bg-surface)]"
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
              <label className="block text-sm font-medium">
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
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                >
                  {religions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.labelEn}
                    </option>
                  ))}
                </select>
              </label>

              {castes.length > 0 ? (
                <label className="block text-sm font-medium">
                  Caste
                  <select
                    value={form.casteId}
                    onChange={(e) => setForm({ ...form, casteId: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  >
                    <option value="">Select Hindu caste</option>
                    {castes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.labelEn}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {denominations.length > 0 ? (
                <label className="block text-sm font-medium">
                  Denomination
                  <select
                    value={form.denominationId}
                    onChange={(e) => setForm({ ...form, denominationId: e.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                  >
                    <option value="">Select Christian denomination</option>
                    {denominations.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.labelEn}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>

            <label className="block text-sm font-medium">
              Other / Specific Community Details (optional)
              <input
                type="text"
                maxLength={120}
                value={form.communityOther}
                onChange={(e) => setForm({ ...form, communityOther: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
              />
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                State *
                <select
                  value={form.stateId}
                  onChange={(e) => setForm({ ...form, stateId: e.target.value, cityId: "" })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                >
                  {states.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.labelEn}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm font-medium">
                City
                <select
                  value={form.cityId}
                  onChange={(e) => setForm({ ...form, cityId: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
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
              <label className="block text-sm font-medium">
                Education Summary
                <input
                  type="text"
                  maxLength={180}
                  value={form.educationSummary}
                  onChange={(e) => setForm({ ...form, educationSummary: e.target.value })}
                  placeholder="e.g., B.Tech Computer Science"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </label>
              <label className="block text-sm font-medium">
                Occupation Summary
                <input
                  type="text"
                  maxLength={180}
                  value={form.occupationSummary}
                  onChange={(e) => setForm({ ...form, occupationSummary: e.target.value })}
                  placeholder="e.g., Software Engineer in Hyderabad"
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Preferred Call Window
                <input
                  type="text"
                  maxLength={120}
                  value={form.preferredCallWindow}
                  onChange={(e) => setForm({ ...form, preferredCallWindow: e.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
                />
              </label>
              <label className="block text-sm font-medium">
                Preferred Call Language
                <select
                  value={form.callLanguage}
                  onChange={(e) =>
                    setForm({ ...form, callLanguage: e.target.value as "en" | "te" | "hi" })
                  }
                  className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm"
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
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-5 py-2 text-sm font-semibold text-[var(--bg-surface)]"
              >
                <span>Next Step</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <p className="text-sm font-semibold text-[var(--ink-primary)]">
              Required Declarations Before Desk Verification Call
            </p>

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
                  "I have read the draft Privacy Notice and agree to registration-desk verification.",
              },
              {
                key: "offsitePaymentUnderstood" as const,
                label:
                  "I understand Lifepartner24 never accepts online payments on this website; fee instructions are given only on a verified desk call.",
              },
            ].map((item) => (
              <label key={item.key} className="flex items-start gap-2.5 text-sm">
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
                  className="mt-1 h-4 w-4 rounded"
                />
                <span>{item.label}</span>
              </label>
            ))}

            <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={form.subjectCannotConsent}
                onChange={(e) => setForm({ ...form, subjectCannotConsent: e.target.checked })}
                className="mt-0.5 h-4 w-4 rounded"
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
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-semibold"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                <span>Back</span>
              </button>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--ink-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--bg-surface)] disabled:opacity-50"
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
