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

export function DeskCaseClient({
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

  // Call log form
  const [calledParty, setCalledParty] = useState<"submitter" | "subject" | "counterparty">("subject");
  const [calledDifferentNumber, setCalledDifferentNumber] = useState(false);
  const [outcome, setOutcome] = useState<
    "reached" | "no_answer" | "busy" | "switched_off" | "wrong_number" | "declined" | "callback_requested"
  >("reached");
  const [recordingNoticeGiven, setRecordingNoticeGiven] = useState(true);
  const [callNotes, setCallNotes] = useState("");

  // Consent form
  const [consentGivenBy, setConsentGivenBy] = useState<"subject" | "submitter">("subject");
  const [consentDiffNum, setConsentDiffNum] = useState(true);
  const [evidenceNote, setEvidenceNote] = useState("");

  // Checklist for T07 ConsentVerified
  const [checklist, setChecklist] = useState({
    submitterIdentity: false,
    relationship: false,
    subjectConsent: false,
    minimumAge: false,
    serviceExplained: false,
    offsitePaymentExplained: false,
    recordingNotice: true,
  });

  // Plan selector for T11 PaymentPending
  const [selectedPlanId, setSelectedPlanId] = useState(
    ws.caseInfo.planId ?? ws.activePlans[0]?.id ?? "",
  );
  const [busy, setBusy] = useState<string | null>(null);

  const reloadWorkspace = async () => {
    const fresh = await apiRequest<Workspace>(`/api/desk/cases/${ws.caseInfo.id}`);
    setWs(fresh);
    router.refresh();
  };

  const revealPhone = async () => {
    setBusy("phone");
    try {
      const res = await apiRequest<{ phoneE164: string }>(`/api/desk/cases/${ws.caseInfo.id}`, {
        method: "POST",
        csrfToken,
        body: { action: "reveal_phone" },
      });
      setRevealedPhone(res.phoneE164);
      pushToast("Phone reveal logged in audit trail.", "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Permission denied.", "error");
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
        biodata: { fullName: string | null; designation: string | null; employer: string | null } | null;
      }>(`/api/desk/cases/${ws.caseInfo.id}`, {
        method: "POST",
        csrfToken,
        body: { action: "full_profile" },
      });
      setFullProfile(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Permission denied (P06).", "error");
    } finally {
      setBusy(null);
    }
  };

  const logCall = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("call");
    try {
      await apiRequest(`/api/desk/cases/${ws.caseInfo.id}`, {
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
        `/api/desk/cases/${ws.caseInfo.id}`,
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
          ? "Listing consent recorded and flagged for desk lead review (same-number third party)."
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
      await apiRequest(`/api/desk/cases/${ws.caseInfo.id}`, {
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
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl font-semibold">
              {ws.profileSummary.subjectName}
            </h1>
            <StatusBadge label={ws.caseInfo.state} />
          </div>
          <p className="mt-1 text-xs text-[var(--ink-secondary)]">
            Ref: <span className="font-mono font-semibold">{ws.caseInfo.refCode}</span> ·{" "}
            {ws.profileSummary.relationship} · {ws.profileSummary.gender} ·{" "}
            {ws.profileSummary.maritalStatus} · Phone ending ···{ws.profileSummary.phoneLast4}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {ws.capabilities.canRevealPhone ? (
            <button
              type="button"
              disabled={busy === "phone"}
              onClick={() => void revealPhone()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-3.5 py-2 text-xs font-semibold"
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{revealedPhone ?? "Reveal Phone (Audited)"}</span>
            </button>
          ) : null}

          {ws.capabilities.canViewFullProfile ? (
            <button
              type="button"
              disabled={busy === "full_profile"}
              onClick={() => void loadFullProfile()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3.5 py-2 text-xs font-semibold"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>View Full Biodata (P06)</span>
            </button>
          ) : null}

          {["Active", "MatchSuggested", "MemberInterested"].includes(ws.caseInfo.state) ? (
            <Link
              href={`/desk/matching/${encodeURIComponent(ws.caseInfo.id)}`}
              className="inline-flex items-center rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
            >
              Run Matching
            </Link>
          ) : null}
        </div>
      </div>

      {fullProfile ? (
        <section className="space-y-3 rounded-2xl border border-[var(--accent-gold)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-card)]">
          <WatermarkOverlay watermark={fullProfile.watermark} />
          <div className="grid gap-3 text-xs sm:grid-cols-3">
            <div>
              <span className="text-[var(--ink-muted)]">Self-Declared DOB</span>
              <p className="font-semibold">{fullProfile.dobIso}</p>
            </div>
            <div>
              <span className="text-[var(--ink-muted)]">Biodata Full Name</span>
              <p className="font-semibold">{fullProfile.biodata?.fullName ?? "—"}</p>
            </div>
            <div>
              <span className="text-[var(--ink-muted)]">Role / Employer</span>
              <p className="font-semibold">
                {fullProfile.biodata?.designation ?? "—"} / {fullProfile.biodata?.employer ?? "—"}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* Transitions & Verification Checklist */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h2 className="font-display text-2xl font-semibold">Workflow Actions</h2>

        <div className="mt-4 flex flex-wrap gap-2.5">
          {ws.caseInfo.state === "DeskCallPending" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T04", "Called")}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
            >
              T04 · Mark Called
            </button>
          ) : null}

          {ws.caseInfo.state === "PaymentConfirmed" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T14", "Approved")}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
            >
              T14 · Approve Membership
            </button>
          ) : null}

          {ws.caseInfo.state === "Approved" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T16", "Stage2Open")}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
            >
              T16 · Open Stage 2 Form
            </button>
          ) : null}

          {ws.caseInfo.state === "Stage2Received" ? (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T18", "UnderReview")}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
            >
              T18 · Begin Review (UnderReview)
            </button>
          ) : null}

          {ws.caseInfo.state === "UnderReview" ? (
            <>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void runTransition("T20", "Active")}
                className="rounded-xl bg-[var(--status-success)] px-4 py-2 text-xs font-semibold text-white"
              >
                T20 · Activate Profile (Matchable)
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() =>
                  void runTransition("T19", "Stage2Open", {
                    notes: "Desk requested changes to Stage 2 biodata",
                  })
                }
                className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-semibold"
              >
                T19 · Request Changes
              </button>
            </>
          ) : null}
        </div>

        {ws.caseInfo.state === "Called" ? (
          <div className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
            <p className="text-xs font-semibold uppercase tracking-wide">
              T07 Verification Call Checklist
            </p>
            <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
              {(
                [
                  ["submitterIdentity", "Submitter identity verified"],
                  ["relationship", "Relationship confirmed"],
                  ["subjectConsent", "Spoke to subject & consent verified"],
                  ["minimumAge", "Self-declared minimum age confirmed"],
                  ["serviceExplained", "Service & match process explained"],
                  ["offsitePaymentExplained", "Off-site fee & anti-fraud rule explained"],
                ] as const
              ).map(([k, lbl]) => (
                <label key={k} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(checklist[k])}
                    onChange={(e) =>
                      setChecklist({ ...checklist, [k]: e.target.checked })
                    }
                    className="h-4 w-4 rounded"
                  />
                  <span>{lbl}</span>
                </label>
              ))}
            </div>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void runTransition("T07", "ConsentVerified", { checklist })}
              className="mt-4 rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
            >
              T07 · Mark ConsentVerified
            </button>
          </div>
        ) : null}

        {ws.caseInfo.state === "ConsentVerified" ? (
          <div className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
            <select
              value={selectedPlanId}
              onChange={(e) => setSelectedPlanId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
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
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)] disabled:opacity-50"
            >
              T11 · Select Plan & Move to PaymentPending
            </button>
          </div>
        ) : null}
      </section>

      {/* Log Call & Record Consent */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => void logCall(e)}
          className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
        >
          <h2 className="font-display text-2xl font-semibold">Log Verification Call</h2>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="block">
              Party Called
              <select
                value={calledParty}
                onChange={(e) =>
                  setCalledParty(e.target.value as "submitter" | "subject" | "counterparty")
                }
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
              >
                <option value="subject">Subject</option>
                <option value="submitter">Submitter</option>
                <option value="counterparty">Counterparty</option>
              </select>
            </label>
            <label className="block">
              Outcome
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as typeof outcome)}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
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
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={calledDifferentNumber}
              onChange={(e) => setCalledDifferentNumber(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            <span>Called a different number from submitter&apos;s number</span>
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={recordingNoticeGiven}
              onChange={(e) => setRecordingNoticeGiven(e.target.checked)}
              className="h-4 w-4 rounded"
            />
            <span>Call recording notice given (when applicable)</span>
          </label>
          <textarea
            rows={2}
            value={callNotes}
            onChange={(e) => setCallNotes(e.target.value)}
            placeholder="Call summary notes (never include OTP or financial account numbers)..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={busy === "call"}
            className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
          >
            Save Call Attempt
          </button>
        </form>

        <form
          onSubmit={(e) => void grantListingConsent(e)}
          className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <h2 className="font-display text-2xl font-semibold">Record Subject Listing Consent</h2>
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="block">
              Given By
              <select
                value={consentGivenBy}
                onChange={(e) => setConsentGivenBy(e.target.value as "subject" | "submitter")}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
              >
                <option value="subject">Subject (Required for listing)</option>
                <option value="submitter">Submitter</option>
              </select>
            </label>
            <label className="flex items-center gap-2 pt-5">
              <input
                type="checkbox"
                checked={consentDiffNum}
                onChange={(e) => setConsentDiffNum(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <span>Called different number</span>
            </label>
          </div>
          <input
            type="text"
            value={evidenceNote}
            onChange={(e) => setEvidenceNote(e.target.value)}
            placeholder="Verification call evidence note..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
          />
          <button
            type="submit"
            disabled={busy === "consent"}
            className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 text-xs font-semibold text-[var(--bg-surface)]"
          >
            Record Listing Consent
          </button>
        </form>
      </div>

      {/* Call Logs & Transitions History */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <h3 className="font-display text-xl font-semibold">Call Log History</h3>
          <ul className="mt-3 space-y-2 text-xs">
            {ws.calls.map((c) => (
              <li key={c.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                <p className="font-semibold">
                  {c.outcome} · {c.calledDifferentNumber ? "Different number" : "Registered number"}
                </p>
                <p className="text-[var(--ink-muted)]">{formatIstDateTime(c.startedAt)}</p>
                {c.notes ? <p className="mt-1 text-[var(--ink-secondary)]">{c.notes}</p> : null}
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
          <h3 className="font-display text-xl font-semibold">Consent & Transition Register</h3>
          <ul className="mt-3 space-y-2 text-xs">
            {ws.consents.map((cn) => (
              <li key={cn.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                <span className="font-semibold">{cn.consentType}</span> — {cn.status} ({cn.givenBy}
                , {cn.method}) · {formatIstDateTime(cn.createdAt)}
              </li>
            ))}
            {ws.transitions.map((tr) => (
              <li key={tr.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                <span className="font-mono font-semibold">{tr.transitionId}</span>:{" "}
                {tr.fromState ?? "START"} → {tr.toState} · {formatIstDateTime(tr.createdAt)}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
