"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Phone } from "lucide-react";
import type { StaffCaseWorkspace } from "@/lib/contracts";
import { apiRequest, formatInrFromPaise } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { PhotoLightbox } from "./PhotoLightbox";
import { StatusBadge, WatermarkOverlay } from "./UiPrimitives";

type Workspace = StaffCaseWorkspace;

export function AdminCaseClient({
  csrfToken,
  initialWorkspace,
}: {
  csrfToken: string;
  initialWorkspace: Workspace;
}) {
  const router = useRouter();
  const { pushToast } = useAppShell();
  const [ws, setWs] = useState(initialWorkspace);
  const [revealedPhone, setRevealedPhone] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [fullProfile, setFullProfile] = useState<{
    dobIso: string;
    watermark: string;
    gender?: string;
    relationship?: string;
    maritalStatus?: string;
    heightCm?: number | null;
    diet?: string | null;
    educationSummary?: string | null;
    occupationSummary?: string | null;
    biodata: {
      fullName: string | null;
      designation: string | null;
      employer: string | null;
      institution?: string | null;
      annualIncome?: string | null;
      currentCity?: string | null;
      workCity?: string | null;
      yearOfPassing?: number | null;
      gotra?: string | null;
      nakshatra?: string | null;
      rashi?: string | null;
      churchDiocese?: string | null;
      familyContactName?: string | null;
      familyContactPhone?: string | null;
      family?: Record<string, string> | null;
    } | null;
    photos?: Array<{
      id: string;
      isPrimary: boolean;
      moderationStatus: string;
      previewUrl: string;
    }>;
  } | null>(null);

  const [checklist, setChecklist] = useState({
    submitterIdentity: false,
    relationship: false,
    subjectConsent: false,
    minimumAge: false,
    serviceExplained: false,
    offsitePaymentExplained: false,
    recordingNotice: true,
  });

  const [selectedPlanId, setSelectedPlanId] = useState(
    ws.caseInfo.planId ?? ws.activePlans[0]?.id ?? "",
  );
  const [busy, setBusy] = useState<string | null>(null);

  const reloadWorkspace = async () => {
    const fresh = await apiRequest<Workspace>(`/api/admin/cases/${ws.caseInfo.id}`);
    setWs(fresh);
    router.refresh();
  };

  const revealPhone = async () => {
    setBusy("phone");
    try {
      const res = await apiRequest<{ phoneE164: string }>(`/api/admin/cases/${ws.caseInfo.id}`, {
        method: "POST",
        csrfToken,
        body: { action: "reveal_phone" },
      });
      setRevealedPhone(res.phoneE164);
      pushToast("Phone reveal logged in audit trail.", "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not reveal phone.", "error");
    } finally {
      setBusy(null);
    }
  };

  const loadFullProfile = async () => {
    setBusy("full_profile");
    try {
      const res = await apiRequest<NonNullable<typeof fullProfile>>(
        `/api/admin/cases/${ws.caseInfo.id}`,
        {
          method: "POST",
          csrfToken,
          body: { action: "full_profile" },
        },
      );
      setFullProfile(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not load full biodata.", "error");
    } finally {
      setBusy(null);
    }
  };

  const runTransition = async (
    transitionId: string,
    toState: string,
    extra: Record<string, unknown> = {},
  ) => {
    setBusy(transitionId);
    try {
      await apiRequest(`/api/admin/cases/${ws.caseInfo.id}`, {
        method: "POST",
        csrfToken,
        body: {
          action: "transition",
          transitionId,
          toState,
          expectedVersion: ws.caseInfo.version,
          ...extra,
        },
      });
      await reloadWorkspace();
      pushToast(`Case transitioned to ${toState}.`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Transition rejected.", "error");
    } finally {
      setBusy(null);
    }
  };

  const unlockStage2Directly = async () => {
    setBusy("unlock_stage2");
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: {
          action: "update_payment",
          caseId: ws.caseInfo.id,
          feeTotalPaise: 100000,
          amountPaidPaise: 0,
          processAction: "accept",
        },
      });
      await reloadWorkspace();
      pushToast("User verified and Stage 2 biodata unlocked.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not unlock Stage 2.", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="!text-3xl">{ws.profileSummary.subjectName}</h1>
            <StatusBadge label={ws.caseInfo.state} />
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Ref:{" "}
            <span className="font-mono font-semibold text-[var(--ink-primary)]">
              {ws.caseInfo.refCode}
            </span>{" "}
            · {ws.profileSummary.relationship} · {ws.profileSummary.gender} ·{" "}
            {ws.profileSummary.maritalStatus} ·{" "}
            {ws.profileSummary.phoneE164 ?? `Phone ending ···${ws.profileSummary.phoneLast4}`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {ws.capabilities.canRevealPhone ? (
            <button
              type="button"
              disabled={busy === "phone"}
              onClick={() => void revealPhone()}
              className="lp-btn lp-btn-quiet lp-btn-sm"
            >
              <Phone className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
              <span>{revealedPhone ?? "Reveal Phone (Audited)"}</span>
            </button>
          ) : null}

          {ws.capabilities.canViewFullProfile ? (
            <button
              type="button"
              disabled={busy === "full_profile"}
              onClick={() => void loadFullProfile()}
              className="lp-btn lp-btn-quiet lp-btn-sm"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View Full Biodata</span>
            </button>
          ) : null}

          {["Active", "MatchSuggested", "MemberInterested"].includes(ws.caseInfo.state) ? (
            <Link
              href={`/admin/matching/${encodeURIComponent(ws.caseInfo.id)}`}
              className="lp-btn lp-btn-primary lp-btn-sm"
            >
              Run Matching
            </Link>
          ) : null}
        </div>
      </header>

      {fullProfile ? (
        <section className="lp-card space-y-4 border-[#C6B16D] p-5">
          <WatermarkOverlay watermark={fullProfile.watermark} />
          <div className="grid gap-3 text-xs sm:grid-cols-3 lg:grid-cols-4">
            <div>
              <span className="text-[#69686A]">Biodata Full Name</span>
              <p className="font-semibold text-[#303039]">
                {fullProfile.biodata?.fullName ?? ws.profileSummary.subjectName}
              </p>
            </div>
            <div>
              <span className="text-[#69686A]">Self-Declared DOB</span>
              <p className="font-semibold text-[#303039]">{fullProfile.dobIso}</p>
            </div>
            <div>
              <span className="text-[#69686A]">Gender / Marital Status</span>
              <p className="font-semibold capitalize text-[#303039]">
                {fullProfile.gender ?? "—"} · {(fullProfile.maritalStatus ?? "—").replace(/_/g, " ")}
              </p>
            </div>
            <div>
              <span className="text-[#69686A]">Height / Current City</span>
              <p className="font-semibold text-[#303039]">
                {fullProfile.heightCm ? `${fullProfile.heightCm} cm` : "—"} ·{" "}
                {fullProfile.biodata?.currentCity ?? "—"}
              </p>
            </div>
            <div>
              <span className="text-[#69686A]">Education / College</span>
              <p className="font-semibold text-[#303039]">
                {fullProfile.educationSummary ?? "—"} · {fullProfile.biodata?.institution ?? "—"}
                {fullProfile.biodata?.yearOfPassing ? ` (${fullProfile.biodata.yearOfPassing})` : ""}
              </p>
            </div>
            <div>
              <span className="text-[#69686A]">Role / Employer</span>
              <p className="font-semibold text-[#303039]">
                {fullProfile.biodata?.designation ?? fullProfile.occupationSummary ?? "—"} /{" "}
                {fullProfile.biodata?.employer ?? "—"}
              </p>
            </div>
            <div>
              <span className="text-[#69686A]">Work City / Annual Income</span>
              <p className="font-semibold text-[#303039]">
                {fullProfile.biodata?.workCity ?? "—"} · {fullProfile.biodata?.annualIncome ?? "—"}
              </p>
            </div>
            <div>
              <span className="text-[#69686A]">Contact Person / Phone</span>
              <p className="font-semibold text-[#303039]">
                {fullProfile.biodata?.familyContactName ?? "—"} ·{" "}
                {fullProfile.biodata?.familyContactPhone ?? "—"}
              </p>
            </div>
          </div>

          {fullProfile.biodata?.family && Object.keys(fullProfile.biodata.family).length > 0 ? (
            <div className="border-t border-[var(--border-subtle)] pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#69686A]">
                Family &amp; About Details
              </p>
              <div className="mt-2 grid gap-2 text-xs sm:grid-cols-3">
                {Object.entries(fullProfile.biodata.family)
                  .filter(([, val]) => Boolean(val))
                  .map(([key, val]) => (
                    <div key={key}>
                      <span className="capitalize text-[#69686A]">
                        {key.replace(/([A-Z])/g, " $1").trim()}
                      </span>
                      <p className="font-medium text-[#303039]">{val}</p>
                    </div>
                  ))}
              </div>
            </div>
          ) : null}

          {fullProfile.photos && fullProfile.photos.length > 0 ? (
            <div className="border-t border-[var(--border-subtle)] pt-3">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#69686A]">
                Uploaded Photographs ({fullProfile.photos.length})
              </p>
              <div className="flex flex-wrap gap-3">
                {fullProfile.photos.map((ph, idx) => (
                  <button
                    key={ph.id}
                    type="button"
                    onClick={() => setLightboxIdx(idx)}
                    aria-label={`Enlarge member photo ${idx + 1}`}
                    className="cursor-zoom-in overflow-hidden rounded-lg border border-[var(--border-subtle)] focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ph.previewUrl}
                      alt="Member photograph"
                      className="h-24 w-24 object-cover object-top transition duration-200 hover:scale-105"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="lp-card p-6">
        <h2 className="font-display text-2xl font-semibold text-[#303039]">Workflow Actions</h2>

        <div className="mt-4 flex flex-wrap gap-2.5">
          {[
            "Submitted",
            "DeskCallPending",
            "Called",
            "ConsentVerified",
            "PaymentPending",
            "PaymentConfirmed",
            "Approved",
          ].includes(ws.caseInfo.state) ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void unlockStage2Directly()}
              className="inline-flex items-center rounded-full bg-[#2E7D4F] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#25663f] disabled:opacity-50"
            >
              Verify &amp; Unlock Stage 2 Biodata
            </button>
          ) : null}

          {ws.caseInfo.state === "DeskCallPending" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T04", "Called")}
              className="lp-btn-quiet px-4 py-2 text-xs"
            >
              Mark Verification Call Placed
            </button>
          ) : null}

          {ws.caseInfo.state === "PaymentConfirmed" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T14", "Approved")}
              className="lp-btn-quiet px-4 py-2 text-xs"
            >
              Approve Membership
            </button>
          ) : null}

          {ws.caseInfo.state === "Stage2Received" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T18", "UnderReview")}
              className="lp-btn-primary px-4 py-2 text-xs"
            >
              Begin Final Review
            </button>
          ) : null}

          {ws.caseInfo.state === "UnderReview" ? (
            <>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void runTransition("T20", "Active")}
                className="inline-flex items-center rounded-full bg-[#2E7D4F] px-4 py-2 text-xs font-medium text-white"
              >
                Activate Profile (Matchable)
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void runTransition("T19", "Stage2Open", {
                    notes: "Administrator requested changes to Stage 2 biodata",
                  })
                }
                className="lp-btn-quiet px-4 py-2 text-xs"
              >
                Request Changes
              </button>
            </>
          ) : null}
        </div>

        {ws.caseInfo.state === "Called" ? (
          <div className="mt-5 rounded-xl border border-[#E6E1D3] bg-[#F1EFE4] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#303039]">
              Verification Call Checklist
            </p>
            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              {(
                [
                  ["submitterIdentity", "Submitter identity verified"],
                  ["relationship", "Relationship confirmed"],
                  ["subjectConsent", "Spoke to subject & consent verified"],
                  ["minimumAge", "Self-declared minimum age confirmed"],
                  ["serviceExplained", "Service & match process explained"],
                  ["offsitePaymentExplained", "Off-site fee instructions shared on call"],
                ] as const
              ).map(([k, lbl]) => (
                <label key={k} className="flex items-center gap-2 text-[#303039]">
                  <input
                    type="checkbox"
                    checked={Boolean(checklist[k])}
                    onChange={(e) => setChecklist({ ...checklist, [k]: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#ED3982]"
                  />
                  <span>{lbl}</span>
                </label>
              ))}
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T07", "ConsentVerified", { checklist })}
              className="lp-btn-primary mt-4 px-5 py-2 text-xs"
            >
              Mark Consent Verified
            </button>
          </div>
        ) : null}

        {ws.caseInfo.state === "ConsentVerified" ? (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-[#E6E1D3] bg-[#F1EFE4] p-4">
            <select
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="lp-input max-w-xs"
            >
              {ws.activePlans.map((pl) => (
                <option key={pl.id} value={pl.id}>
                  {pl.name} ({formatInrFromPaise(pl.pricePaise)})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={busy !== null || !selectedPlanId}
              onClick={() =>
                void runTransition("T11", "PaymentPending", { planId: selectedPlanId })
              }
              className="lp-btn-primary px-4 py-2 text-xs disabled:opacity-50"
            >
              Select Plan &amp; Move to Payment Pending
            </button>
          </div>
        ) : null}
      </section>

      <PhotoLightbox
        images={(fullProfile?.photos ?? []).map((ph, idx) => ({
          src: ph.previewUrl,
          alt: `Member photograph ${idx + 1}`,
          caption: ph.moderationStatus,
        }))}
        initialIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
      />
    </div>
  );
}
