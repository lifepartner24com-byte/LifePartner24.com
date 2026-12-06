"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Phone, ShieldCheck } from "lucide-react";
import type { getStaffCaseWorkspace } from "@/server/dal";
import { apiRequest, formatInrFromPaise, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { StatusBadge, WatermarkOverlay } from "./UiPrimitives";

type Workspace = ReturnType<typeof getStaffCaseWorkspace>;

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
  const [fullProfile, setFullProfile] = useState<{
    dobIso: string;
    watermark: string;
    biodata: { fullName: string | null; designation: string | null; employer: string | null } | null;
  } | null>(null);

  const [calledParty, setCalledParty] = useState<"submitter" | "subject" | "counterparty">(
    "subject",
  );
  const [calledDifferentNumber, setCalledDifferentNumber] = useState(false);
  const [outcome, setOutcome] = useState<
    | "reached"
    | "no_answer"
    | "busy"
    | "switched_off"
    | "wrong_number"
    | "declined"
    | "callback_requested"
  >("reached");
  const [recordingNoticeGiven, setRecordingNoticeGiven] = useState(true);
  const [callNotes, setCallNotes] = useState("");

  const [consentGivenBy, setConsentGivenBy] = useState<"subject" | "submitter">("subject");
  const [consentDiffNum, setConsentDiffNum] = useState(true);
  const [evidenceNote, setEvidenceNote] = useState("");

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
      const res = await apiRequest<{
        dobIso: string;
        watermark: string;
        biodata: {
          fullName: string | null;
          designation: string | null;
          employer: string | null;
        } | null;
      }>(`/api/admin/cases/${ws.caseInfo.id}`, {
        method: "POST",
        csrfToken,
        body: { action: "full_profile" },
      });
      setFullProfile(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not load full biodata.", "error");
    } finally {
      setBusy(null);
    }
  };

  const logCall = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("call");
    try {
      await apiRequest(`/api/admin/cases/${ws.caseInfo.id}`, {
        method: "POST",
        csrfToken,
        body: {
          action: "log_call",
          calledParty,
          calledDifferentNumber,
          outcome,
          recordingNoticeGiven,
          recordingConsent: "not_recorded",
          notes: callNotes || null,
        },
      });
      setCallNotes("");
      await reloadWorkspace();
      pushToast("Call attempt logged.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Failed to log call.", "error");
    } finally {
      setBusy(null);
    }
  };

  const grantListingConsent = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("consent");
    try {
      const res = await apiRequest<{ flaggedSameNumber: boolean }>(
        `/api/admin/cases/${ws.caseInfo.id}`,
        {
          method: "POST",
          csrfToken,
          body: {
            action: "record_consent",
            profileId: ws.profileSummary.id,
            consentType: "listing",
            status: "granted",
            givenBy: consentGivenBy,
            method: "phone_call",
            calledDifferentNumber: consentDiffNum,
            noticeVersion: "2026.1",
            purposeCode: "verification_listing",
            evidenceNote: evidenceNote || null,
          },
        },
      );
      setEvidenceNote("");
      await reloadWorkspace();
      pushToast(
        res.flaggedSameNumber
          ? "Listing consent recorded and flagged for review (same-number third party)."
          : "Listing consent recorded.",
        res.flaggedSameNumber ? "info" : "success",
      );
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Failed to record consent.", "error");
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

  return (
    <div className="space-y-6">
      <div className="lp-card flex flex-wrap items-start justify-between gap-4 p-6 sm:p-8">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl font-semibold text-[#303039]">
              {ws.profileSummary.subjectName}
            </h1>
            <StatusBadge label={ws.caseInfo.state} />
          </div>
          <p className="mt-1 text-xs text-[#69686A]">
            Ref: <span className="font-mono font-semibold text-[#303039]">{ws.caseInfo.refCode}</span>{" "}
            · {ws.profileSummary.relationship} · {ws.profileSummary.gender} ·{" "}
            {ws.profileSummary.maritalStatus} · Phone ending ···{ws.profileSummary.phoneLast4}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {ws.capabilities.canRevealPhone ? (
            <button
              type="button"
              disabled={busy === "phone"}
              onClick={() => void revealPhone()}
              className="lp-btn-quiet border-[#DED1A3] bg-[#F1EFE4] px-3.5 py-2 text-xs"
            >
              <Phone className="h-3.5 w-3.5 text-[#8E7735]" aria-hidden="true" />
              <span>{revealedPhone ?? "Reveal Phone (Audited)"}</span>
            </button>
          ) : null}

          {ws.capabilities.canViewFullProfile ? (
            <button
              type="button"
              disabled={busy === "full_profile"}
              onClick={() => void loadFullProfile()}
              className="lp-btn-quiet px-3.5 py-2 text-xs"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View Full Biodata</span>
            </button>
          ) : null}

          {["Active", "MatchSuggested", "MemberInterested"].includes(ws.caseInfo.state) ? (
            <Link
              href={`/admin/matching/${encodeURIComponent(ws.caseInfo.id)}`}
              className="lp-btn-primary px-4 py-2 text-xs"
            >
              Run Matching
            </Link>
          ) : null}
        </div>
      </div>

      {fullProfile ? (
        <section className="lp-card space-y-3 border-[#C6B16D] p-5">
          <WatermarkOverlay watermark={fullProfile.watermark} />
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <div>
              <span className="text-[#69686A]">Self-Declared DOB</span>
              <p className="font-semibold text-[#303039]">{fullProfile.dobIso}</p>
            </div>
            <div>
              <span className="text-[#69686A]">Biodata Full Name</span>
              <p className="font-semibold text-[#303039]">
                {fullProfile.biodata?.fullName ?? "—"}
              </p>
            </div>
            <div>
              <span className="text-[#69686A]">Role / Employer</span>
              <p className="font-semibold text-[#303039]">
                {fullProfile.biodata?.designation ?? "—"} / {fullProfile.biodata?.employer ?? "—"}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <section className="lp-card p-6">
        <h2 className="font-display text-2xl font-semibold text-[#303039]">Workflow Actions</h2>

        <div className="mt-4 flex flex-wrap gap-2.5">
          {ws.caseInfo.state === "DeskCallPending" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T04", "Called")}
              className="lp-btn-primary px-4 py-2 text-xs"
            >
              Mark Verification Call Placed
            </button>
          ) : null}

          {ws.caseInfo.state === "PaymentConfirmed" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T14", "Approved")}
              className="lp-btn-primary px-4 py-2 text-xs"
            >
              Approve Membership
            </button>
          ) : null}

          {ws.caseInfo.state === "Approved" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T16", "Stage2Open")}
              className="lp-btn-primary px-4 py-2 text-xs"
            >
              Open Stage 2 Form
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

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={(e) => void logCall(e)} className="lp-card space-y-3 p-6">
          <h2 className="font-display text-2xl font-semibold text-[#303039]">
            Log Verification Call
          </h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="lp-label block">
              Party Called
              <select
                value={calledParty}
                onChange={(e) =>
                  setCalledParty(e.target.value as "submitter" | "subject" | "counterparty")
                }
                className="lp-input mt-1"
              >
                <option value="subject">Subject</option>
                <option value="submitter">Submitter</option>
                <option value="counterparty">Counterparty</option>
              </select>
            </label>
            <label className="lp-label block">
              Outcome
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as typeof outcome)}
                className="lp-input mt-1"
              >
                <option value="reached">Reached</option>
                <option value="callback_requested">Callback Requested</option>
                <option value="no_answer">No Answer</option>
                <option value="busy">Busy</option>
                <option value="switched_off">Switched Off</option>
                <option value="wrong_number">Wrong Number</option>
                <option value="declined">Declined</option>
              </select>
            </label>
          </div>
          <label className="flex items-center gap-2 text-xs text-[#303039]">
            <input
              type="checkbox"
              checked={calledDifferentNumber}
              onChange={(e) => setCalledDifferentNumber(e.target.checked)}
              className="h-4 w-4 accent-[#ED3982]"
            />
            <span>Called a different number from submitter&apos;s number</span>
          </label>
          <label className="flex items-center gap-2 text-xs text-[#303039]">
            <input
              type="checkbox"
              checked={recordingNoticeGiven}
              onChange={(e) => setRecordingNoticeGiven(e.target.checked)}
              className="h-4 w-4 accent-[#ED3982]"
            />
            <span>Call recording notice given (when applicable)</span>
          </label>
          <textarea
            rows={2}
            value={callNotes}
            onChange={(e) => setCallNotes(e.target.value)}
            placeholder="Call summary notes (do not include financial account numbers)..."
            className="lp-input"
          />
          <button
            type="submit"
            disabled={busy === "call"}
            className="lp-btn-primary px-5 py-2 text-xs"
          >
            Save Call Attempt
          </button>
        </form>

        <form onSubmit={(e) => void grantListingConsent(e)} className="lp-card space-y-3 p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#C6B16D]" aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Record Subject Listing Consent
            </h2>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="lp-label block">
              Given By
              <select
                value={consentGivenBy}
                onChange={(e) => setConsentGivenBy(e.target.value as "subject" | "submitter")}
                className="lp-input mt-1"
              >
                <option value="subject">Subject (Required for listing)</option>
                <option value="submitter">Submitter</option>
              </select>
            </label>
            <label className="flex items-center gap-2 pt-5 text-xs text-[#303039]">
              <input
                type="checkbox"
                checked={consentDiffNum}
                onChange={(e) => setConsentDiffNum(e.target.checked)}
                className="h-4 w-4 accent-[#ED3982]"
              />
              <span>Called different number</span>
            </label>
          </div>
          <input
            type="text"
            value={evidenceNote}
            onChange={(e) => setEvidenceNote(e.target.value)}
            placeholder="Verification call evidence note..."
            className="lp-input"
          />
          <button
            type="submit"
            disabled={busy === "consent"}
            className="lp-btn-primary px-5 py-2 text-xs"
          >
            Record Listing Consent
          </button>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="lp-card p-6">
          <h3 className="font-display text-xl font-semibold text-[#303039]">Call Log History</h3>
          <ul className="mt-3 space-y-2 text-xs">
            {ws.calls.map((c) => (
              <li key={c.id} className="rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-3">
                <p className="font-semibold text-[#303039]">
                  {c.outcome} ·{" "}
                  {c.calledDifferentNumber ? "Different number" : "Registered number"}
                </p>
                <p className="text-[#69686A]">{formatIstDateTime(c.startedAt)}</p>
                {c.notes ? <p className="mt-1 text-[#69686A]">{c.notes}</p> : null}
              </li>
            ))}
          </ul>
        </section>

        <section className="lp-card p-6">
          <h3 className="font-display text-xl font-semibold text-[#303039]">
            Consent &amp; Transition Register
          </h3>
          <ul className="mt-3 space-y-2 text-xs">
            {ws.consents.map((cn) => (
              <li key={cn.id} className="rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-3">
                <span className="font-semibold text-[#303039]">{cn.consentType}</span> —{" "}
                {cn.status} ({cn.givenBy}, {cn.method}) · {formatIstDateTime(cn.createdAt)}
              </li>
            ))}
            {ws.transitions.map((tr) => (
              <li key={tr.id} className="rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-3">
                <span className="font-mono font-semibold text-[#303039]">{tr.transitionId}</span>:{" "}
                {tr.fromState ?? "START"} → {tr.toState} · {formatIstDateTime(tr.createdAt)}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
