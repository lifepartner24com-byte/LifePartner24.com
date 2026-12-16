"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  HeartHandshake,
  IndianRupee,
  Mail,
  Phone,
  ShieldAlert,
  UserRound,
  X,
} from "lucide-react";
import { apiRequest, formatInrFromPaise, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { PhotoLightbox } from "./PhotoLightbox";
import { BusyButtonContent, StatusBadge } from "./UiPrimitives";

export interface AdminUserWorkspaceData {
  account: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string;
    status: string;
    createdAt: number;
    lastLoginAt: number | null;
  };
  profile: {
    id: string;
    subjectName: string;
    gender: string;
    relationship: string;
    dobIso: string;
    maritalStatus: string;
    religion: string | null;
    community: string | null;
    communityOther: string | null;
    location: string | null;
    heightCm: number | null;
    motherTongue: string | null;
    diet: string | null;
    smoking: string | null;
    drinking: string | null;
    educationSummary: string | null;
    occupationSummary: string | null;
    preferredCallWindow: string | null;
    callLanguage: string | null;
    isMatchable: boolean;
    pausedAt: number | null;
    createdAt: number;
  } | null;
  caseInfo: {
    id: string;
    refCode: string;
    state: string;
    version: number;
    closedOutcome: string | null;
    feeTotalPaise: number;
    amountPaidPaise: number;
    amountPendingPaise: number;
    paymentStatus: "Paid" | "Pending";
    createdAt: number;
    activatedAt: number | null;
    membershipExpiresAt: number | null;
  } | null;
  biodata: {
    fullName: string | null;
    employer: string | null;
    annualIncome: string | null;
    hobbies: string | null;
    gotra: string | null;
    nakshatra: string | null;
    rashi: string | null;
    churchDiocese: string | null;
    family: Record<string, string> | null;
  } | null;
  preferences: {
    ageMin: number;
    ageMax: number;
    maritalStatuses: string[];
    preferredReligion: string | null;
    preferredCommunity: string | null;
    otherExpectations: string | null;
  } | null;
  photos: Array<{
    id: string;
    moderationStatus: string;
    isPrimary: boolean;
    width: number;
    height: number;
    rejectionReason: string | null;
    previewUrl: string;
  }>;
  documents: Array<{
    id: string;
    kind: string;
    pageCount: number;
    moderationStatus: string;
    page1Url: string;
  }>;
  ledgerEntries: Array<{
    id: string;
    receiptNo: string;
    amountPaise: number;
    mode: string;
    transactionRef: string | null;
    receivedOn: string;
    status: string;
    notes: string | null;
    voidReason: string | null;
    recordedAt: number;
  }>;
  matches: {
    mutualMatches: Array<{
      introductionId: string;
      otherCaseId: string;
      otherAccountId: string | null;
      otherRefCode: string;
      otherName: string;
      status: string;
      createdAt: number;
    }>;
    suggestions: Array<{
      suggestionId: string;
      candidateCaseId: string;
      candidateAccountId: string | null;
      candidateRefCode: string;
      candidateName: string;
      status: string;
      score: number;
      updatedAt: number;
    }>;
    candidates: Array<{
      candidateCaseId: string;
      candidateProfileId: string;
      candidateAccountId: string | null;
      refCode: string;
      subjectName: string;
      ageYears: number | null;
      heightCm: number | null;
      educationSummary: string | null;
      occupationSummary: string | null;
      score: number;
      alreadySuggested: boolean;
    }>;
  };
  activePlans: Array<{
    id: string;
    name: string;
    pricePaise: number;
  }>;
}

const VERIFIED_STATES = new Set([
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
]);

function formatText(val: string | null | undefined): string {
  if (!val) return "—";
  return val.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function AdminUserDetailClient({
  csrfToken,
  initialData,
}: {
  csrfToken: string;
  initialData: AdminUserWorkspaceData;
}) {
  const router = useRouter();
  const { pushToast } = useAppShell();
  const [data, setData] = useState(initialData);
  const [tab, setTab] = useState<"biodata" | "payments" | "matches">("biodata");
  const [busy, setBusy] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  // Request changes modal
  const [changesOpen, setChangesOpen] = useState(false);
  const [changesNote, setChangesNote] = useState("");

  // Payment recording form
  const [payAmountRupees, setPayAmountRupees] = useState(
    data.caseInfo?.amountPendingPaise
      ? String(Math.round(data.caseInfo.amountPendingPaise / 100))
      : "1000",
  );
  const [payMode, setPayMode] = useState<"upi" | "bank_transfer" | "cash">("upi");
  const [payRef, setPayRef] = useState("");
  const [payDate, setPayDate] = useState(() =>
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10),
  );
  const [payNotes, setPayNotes] = useState("");

  // Fee update
  const [feeRupees, setFeeRupees] = useState(
    data.caseInfo ? String(Math.round(data.caseInfo.feeTotalPaise / 100)) : "1000",
  );

  // Void entry
  const [voidEntryId, setVoidEntryId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const reload = async () => {
    const fresh = await apiRequest<AdminUserWorkspaceData>(
      `/api/admin/users/${encodeURIComponent(data.account.id)}`,
    );
    setData(fresh);
    if (fresh.caseInfo) {
      setFeeRupees(String(Math.round(fresh.caseInfo.feeTotalPaise / 100)));
      if (fresh.caseInfo.amountPendingPaise > 0) {
        setPayAmountRupees(String(Math.round(fresh.caseInfo.amountPendingPaise / 100)));
      }
    }
    router.refresh();
  };

  const reviewProfile = async (
    decision: "approve" | "reject" | "request_changes",
    reason?: string,
  ) => {
    if (!data.caseInfo) return;
    setBusy(decision);
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: {
          action: "review_profile",
          caseId: data.caseInfo.id,
          decision,
          reason,
        },
      });
      pushToast(
        decision === "approve"
          ? "User verified & activated — now open for matchmaking!"
          : decision === "request_changes"
            ? "Changes requested — user notified."
            : "Case rejected & closed.",
        "success",
      );
      await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update user status.", "error");
    } finally {
      setBusy(null);
    }
  };

  const toggleAccountStatus = async () => {
    const nextStatus = data.account.status === "active" ? "suspended" : "active";
    setBusy("account_status");
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: {
          action: "set_account_status",
          accountId: data.account.id,
          status: nextStatus,
        },
      });
      pushToast(
        nextStatus === "suspended" ? "Account suspended." : "Account reactivated.",
        "success",
      );
      await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update account.", "error");
    } finally {
      setBusy(null);
    }
  };

  const moderatePhoto = async (photoId: string, decision: "approved" | "rejected") => {
    setBusy(`photo:${photoId}`);
    try {
      await apiRequest("/api/admin/review", {
        method: "POST",
        csrfToken,
        body: {
          action: "moderate",
          kind: "photo",
          itemId: photoId,
          decision,
          rejectionReason: decision === "rejected" ? "Photo did not meet quality guidelines" : null,
        },
      });
      pushToast(`Photo ${decision}.`, "success");
      await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not moderate photo.", "error");
    } finally {
      setBusy(null);
    }
  };

  const recordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!data.caseInfo) return;
    const rupees = Number(payAmountRupees);
    if (!Number.isFinite(rupees) || rupees <= 0) {
      pushToast("Enter a valid payment amount.", "error");
      return;
    }
    setBusy("record_payment");
    try {
      await apiRequest("/api/admin/ledger", {
        method: "POST",
        csrfToken,
        body: {
          action: "record",
          caseId: data.caseInfo.id,
          planId: data.activePlans[0]?.id ?? null,
          amountPaise: Math.round(rupees * 100),
          mode: payMode,
          transactionRef: payRef.trim() || null,
          receivedOn: payDate,
          notes: payNotes.trim() || null,
        },
      });
      setPayRef("");
      setPayNotes("");
      pushToast("Payment recorded in ledger.", "success");
      await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not record payment.", "error");
    } finally {
      setBusy(null);
    }
  };

  const saveFee = async () => {
    if (!data.caseInfo) return;
    const rupees = Number(feeRupees);
    if (!Number.isFinite(rupees) || rupees < 0) {
      pushToast("Enter a valid registration fee.", "error");
      return;
    }
    setBusy("save_fee");
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: {
          action: "update_payment",
          caseId: data.caseInfo.id,
          feeTotalPaise: Math.round(rupees * 100),
          amountPaidPaise: data.caseInfo.amountPaidPaise,
          processAction: "save",
        },
      });
      pushToast("Registration fee updated.", "success");
      await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update fee.", "error");
    } finally {
      setBusy(null);
    }
  };

  const voidLedgerEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!voidEntryId || voidReason.trim().length < 4) return;
    setBusy(`void:${voidEntryId}`);
    try {
      await apiRequest("/api/admin/ledger", {
        method: "POST",
        csrfToken,
        body: {
          action: "request_void",
          entryId: voidEntryId,
          voidReason: voidReason.trim(),
        },
      });
      setVoidEntryId(null);
      setVoidReason("");
      pushToast("Receipt voided.", "info");
      await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not void receipt.", "error");
    } finally {
      setBusy(null);
    }
  };

  const suggestMatch = async (candidateProfileId: string) => {
    if (!data.caseInfo) return;
    setBusy(`match:${candidateProfileId}`);
    try {
      await apiRequest(`/api/admin/matching/${encodeURIComponent(data.caseInfo.id)}`, {
        method: "POST",
        csrfToken,
        body: { candidateProfileId },
      });
      pushToast("Match suggestion sent to user.", "success");
      await reload();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not send match suggestion.", "error");
    } finally {
      setBusy(null);
    }
  };

  const isVerified = Boolean(data.caseInfo && VERIFIED_STATES.has(data.caseInfo.state));
  const isClosed = data.caseInfo?.state === "Closed";
  const pendingPhotosCount = data.photos.filter((p) => p.moderationStatus === "pending").length;
  const displayName = data.profile?.subjectName ?? data.account.fullName;

  return (
    <div className="space-y-5">
      {/* Top navigation & breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/admin/users"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Users &amp; Profiles</span>
        </Link>
        <span className="text-xs text-[var(--ink-muted)]">
          Joined {formatIstDateTime(data.account.createdAt)}
        </span>
      </div>

      {/* Main Header Card */}
      <header className="lp-card space-y-4 p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="!text-2xl sm:!text-3xl">{displayName}</h1>
              {data.caseInfo ? (
                <StatusBadge
                  label={
                    isVerified
                      ? "Verified & Active"
                      : isClosed
                        ? data.caseInfo.closedOutcome || "Rejected"
                        : "Pending Verification"
                  }
                />
              ) : (
                <StatusBadge label="No Biodata Yet" />
              )}
              {data.account.status === "suspended" ? <StatusBadge label="Suspended" /> : null}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-secondary)]">
              <span className="font-mono font-semibold text-[var(--accent-gold-text)]">
                {data.caseInfo?.refCode ?? data.account.id.slice(0, 8)}
              </span>
              {data.profile ? (
                <span className="capitalize">
                  {data.profile.gender === "female" ? "Bride" : "Groom"} · For{" "}
                  {data.profile.relationship}
                </span>
              ) : null}
              {data.account.phone && data.account.phone !== "Not set" ? (
                <a
                  href={`tel:${data.account.phone}`}
                  className="inline-flex items-center gap-1 font-semibold text-[var(--ink-primary)] hover:underline"
                >
                  <Phone className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
                  <span>{data.account.phone}</span>
                </a>
              ) : (
                <span className="text-[var(--ink-muted)]">No mobile number</span>
              )}
              {data.account.email ? (
                <a
                  href={`mailto:${data.account.email}`}
                  className="inline-flex items-center gap-1 text-[var(--ink-secondary)] hover:underline"
                >
                  <Mail className="h-3.5 w-3.5 text-[var(--accent-gold-text)]" aria-hidden="true" />
                  <span>{data.account.email}</span>
                </a>
              ) : null}
            </div>
          </div>

          {/* Primary Admin Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {data.caseInfo && !isVerified && !isClosed ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void reviewProfile("approve")}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#2E7D4F] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#25663f] disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                <BusyButtonContent
                  busy={busy === "approve"}
                  idleLabel="Verify & Activate User"
                  busyLabel="Activating..."
                />
              </button>
            ) : null}

            {data.caseInfo && !isClosed ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => {
                  setChangesNote("");
                  setChangesOpen(true);
                }}
                className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[38px] !px-3 !text-xs"
              >
                Request Changes
              </button>
            ) : null}

            {data.caseInfo && !isClosed && !isVerified ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void reviewProfile("reject", "Rejected by admin")}
                className="inline-flex min-h-[38px] items-center rounded-xl border border-[#e5b8b8] bg-[#fdf2f2] px-3 py-2 text-xs font-semibold text-[#b43c3c] transition hover:bg-[#fae2e2] disabled:opacity-50"
              >
                Reject
              </button>
            ) : null}

            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void toggleAccountStatus()}
              className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[38px] !px-3 !text-xs"
            >
              {data.account.status === "active" ? "Suspend Account" : "Activate Account"}
            </button>
          </div>
        </div>

        {/* Quick Summary Strip */}
        <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border-subtle)] pt-4 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Payment Status
            </p>
            <p className="mt-1 text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
              {data.caseInfo
                ? `${data.caseInfo.paymentStatus} · ${formatInrFromPaise(data.caseInfo.amountPaidPaise)}`
                : "—"}
            </p>
            {data.caseInfo ? (
              <p className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                Pending: {formatInrFromPaise(data.caseInfo.amountPendingPaise)}
              </p>
            ) : null}
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Photos
            </p>
            <p className="mt-1 text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
              {data.photos.length} uploaded
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              {pendingPhotosCount > 0 ? `${pendingPhotosCount} pending review` : "All reviewed"}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Mutual Matches
            </p>
            <p className="mt-1 text-sm font-semibold text-[var(--ink-primary)] tabular-nums">
              {data.matches.mutualMatches.length}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)]">
              {data.matches.suggestions.length} suggestion(s)
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
            <p className="text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Account Owner
            </p>
            <p className="mt-1 truncate text-sm font-semibold text-[var(--ink-primary)]">
              {data.account.fullName}
            </p>
            <p className="text-[11px] text-[var(--ink-muted)] capitalize">{data.account.status}</p>
          </div>
        </div>
      </header>

      {/* Section Tabs */}
      <div
        role="tablist"
        aria-label="User workspace tabs"
        className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 sm:inline-flex sm:w-auto"
      >
        {(
          [
            ["biodata", "Biodata & Photos", UserRound],
            ["payments", "Payment & Ledger", IndianRupee],
            ["matches", `Matches (${data.matches.mutualMatches.length + data.matches.candidates.length})`, HeartHandshake],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition sm:px-4 ${
              tab === key
                ? "bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)] shadow-xs"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {/* TAB 1: BIODATA & PHOTOS */}
      {tab === "biodata" ? (
        !data.profile ? (
          <section className="lp-card p-6 text-sm text-[var(--ink-secondary)]">
            This user has registered an account but has not submitted their Biodata yet.
          </section>
        ) : (
          <div className="space-y-4">
            {/* Uploaded Photos with inline moderation */}
            <section className="lp-card space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold">
                  Photos ({data.photos.length})
                </h2>
                {pendingPhotosCount > 0 ? (
                  <span className="rounded-full bg-[var(--accent-gold-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold-text)]">
                    {pendingPhotosCount} awaiting approval
                  </span>
                ) : null}
              </div>

              {data.photos.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">No photos uploaded yet.</p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                  {data.photos.map((ph, idx) => (
                    <div
                      key={ph.id}
                      className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxIdx(idx)}
                        aria-label={`Enlarge photo ${idx + 1} for ${data.profile!.subjectName}`}
                        className="block w-full cursor-zoom-in overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:outline-[var(--accent-gold)]"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={ph.previewUrl}
                          alt={`Photo for ${data.profile!.subjectName}`}
                          className="aspect-square w-full rounded-lg object-cover object-top transition duration-200 hover:scale-[1.03]"
                        />
                      </button>
                      <div className="mt-2 flex items-center justify-between">
                        <StatusBadge label={ph.moderationStatus} />
                        <span className="text-[10px] text-[var(--ink-muted)]">
                          {ph.width}×{ph.height}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        {ph.moderationStatus !== "approved" ? (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void moderatePhoto(ph.id, "approved")}
                            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#2E7D4F] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#25663f] disabled:opacity-50"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                            <span>Approve</span>
                          </button>
                        ) : null}
                        {ph.moderationStatus !== "rejected" ? (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void moderatePhoto(ph.id, "rejected")}
                            className={`inline-flex items-center justify-center gap-1 rounded-lg border border-[#e5b8b8] bg-[#fdf2f2] px-2 py-1 text-[11px] font-semibold text-[#b43c3c] hover:bg-[#fae2e2] disabled:opacity-50 ${
                              ph.moderationStatus === "approved" ? "col-span-2" : ""
                            }`}
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                            <span>Reject</span>
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Basic, Community & Career */}
            <section className="lp-card space-y-4 p-5">
              <h2 className="font-display text-lg font-semibold">
                Basic, Community &amp; Career Details
              </h2>
              <dl className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-[var(--ink-muted)]">Full Name</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.profile.subjectName}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">DOB / Gender / Marital Status</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.profile.dobIso} · {formatText(data.profile.gender)} ·{" "}
                    {formatText(data.profile.maritalStatus)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Religion &amp; Community</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {[data.profile.religion, data.profile.community, data.profile.communityOther]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Location</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.profile.location ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Education</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.profile.educationSummary ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Occupation</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.profile.occupationSummary ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Employer / Annual Income</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.biodata?.employer || "—"} · {data.biodata?.annualIncome || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Height / Mother Tongue</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.profile.heightCm ? `${data.profile.heightCm} cm` : "—"} ·{" "}
                    {data.profile.motherTongue ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Diet / Smoking / Drinking</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {formatText(data.profile.diet)} · {formatText(data.profile.smoking)} ·{" "}
                    {formatText(data.profile.drinking)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Preferred Call Window</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.profile.preferredCallWindow || "—"}
                    {data.profile.callLanguage ? ` (${data.profile.callLanguage.toUpperCase()})` : ""}
                  </dd>
                </div>
                {data.biodata?.hobbies ? (
                  <div className="sm:col-span-2">
                    <dt className="text-[var(--ink-muted)]">Hobbies</dt>
                    <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                      {data.biodata.hobbies}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </section>

            {/* Family & Horoscope */}
            <section className="lp-card space-y-4 p-5">
              <h2 className="font-display text-lg font-semibold">Family &amp; Horoscope</h2>
              <dl className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
                <div>
                  <dt className="text-[var(--ink-muted)]">Father</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {[data.biodata?.family?.fatherName, data.biodata?.family?.fatherOccupation]
                      .filter(Boolean)
                      .join(" — ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Mother</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {[data.biodata?.family?.motherName, data.biodata?.family?.motherOccupation]
                      .filter(Boolean)
                      .join(" — ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Siblings / Native Place</dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {[data.biodata?.family?.siblings, data.biodata?.family?.nativePlace]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">
                    {data.biodata?.churchDiocese ? "Church / Parish" : "Gotra / Nakshatra / Rashi"}
                  </dt>
                  <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                    {data.biodata?.churchDiocese ||
                      [data.biodata?.gotra, data.biodata?.nakshatra, data.biodata?.rashi]
                        .filter(Boolean)
                        .join(" · ") ||
                      "—"}
                  </dd>
                </div>
              </dl>
            </section>

            {/* Partner Preferences */}
            {data.preferences ? (
              <section className="lp-card space-y-4 p-5">
                <h2 className="font-display text-lg font-semibold">Partner Preferences</h2>
                <dl className="grid gap-4 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-[var(--ink-muted)]">Preferred Age</dt>
                    <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                      {data.preferences.ageMin} – {data.preferences.ageMax} yrs
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Preferred Religion</dt>
                    <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                      {data.preferences.preferredReligion ?? "Any"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--ink-muted)]">Preferred Community</dt>
                    <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                      {data.preferences.preferredCommunity ?? "Any"}
                    </dd>
                  </div>
                  {data.preferences.otherExpectations ? (
                    <div className="sm:col-span-3">
                      <dt className="text-[var(--ink-muted)]">Expectations Note</dt>
                      <dd className="mt-0.5 font-semibold text-[var(--ink-primary)]">
                        {data.preferences.otherExpectations}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>
            ) : null}
          </div>
        )
      ) : null}

      {/* TAB 2: PAYMENT & LEDGER */}
      {tab === "payments" ? (
        !data.caseInfo ? (
          <section className="lp-card p-6 text-sm text-[var(--ink-secondary)]">
            Payments can be recorded once this user submits their Biodata.
          </section>
        ) : (
          <div className="space-y-4">
            {/* Registration Fee & Record Payment */}
            <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
              <section className="lp-card space-y-4 p-5">
                <h2 className="font-display text-lg font-semibold">Fee Summary</h2>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-muted)]">Total Fee</span>
                    <span className="font-semibold tabular-nums">
                      {formatInrFromPaise(data.caseInfo.feeTotalPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--ink-muted)]">Amount Paid</span>
                    <span className="font-semibold text-[#2E7D4F] tabular-nums">
                      {formatInrFromPaise(data.caseInfo.amountPaidPaise)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2">
                    <span className="text-[var(--ink-muted)]">Pending Balance</span>
                    <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                      {formatInrFromPaise(data.caseInfo.amountPendingPaise)}
                    </span>
                  </div>
                </div>

                <div className="border-t border-[var(--border-subtle)] pt-3">
                  <label className="lp-label block text-xs">
                    Update Total Fee (₹)
                    <div className="mt-1.5 flex gap-2">
                      <input
                        type="number"
                        min={0}
                        value={feeRupees}
                        onChange={(e) => setFeeRupees(e.target.value)}
                        className="lp-input !mt-0 !min-h-[36px] !py-1 text-xs"
                      />
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={() => void saveFee()}
                        className="lp-btn lp-btn-secondary lp-btn-sm !min-h-[36px] shrink-0 !px-3 !text-xs"
                      >
                        Update
                      </button>
                    </div>
                  </label>
                </div>
              </section>

              <section className="lp-card p-5">
                <h2 className="font-display text-lg font-semibold">Record Payment in Ledger</h2>
                <form onSubmit={(e) => void recordPayment(e)} className="mt-3 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="lp-label block text-xs">
                      Amount (₹) *
                      <input
                        type="number"
                        required
                        min={1}
                        value={payAmountRupees}
                        onChange={(e) => setPayAmountRupees(e.target.value)}
                        className="lp-input mt-1 !min-h-[38px] !py-1.5 text-xs"
                      />
                    </label>
                    <label className="lp-label block text-xs">
                      Mode *
                      <select
                        value={payMode}
                        onChange={(e) => setPayMode(e.target.value as typeof payMode)}
                        className="lp-input mt-1 !min-h-[38px] !py-1.5 text-xs"
                      >
                        <option value="upi">UPI</option>
                        <option value="bank_transfer">Bank Transfer</option>
                        <option value="cash">Cash</option>
                      </select>
                    </label>
                    <label className="lp-label block text-xs">
                      Received Date *
                      <input
                        type="date"
                        required
                        value={payDate}
                        onChange={(e) => setPayDate(e.target.value)}
                        className="lp-input mt-1 !min-h-[38px] !py-1.5 text-xs"
                      />
                    </label>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="lp-label block text-xs">
                      UPI / Transaction Ref {payMode !== "cash" ? "*" : "(optional)"}
                      <input
                        type="text"
                        required={payMode !== "cash"}
                        value={payRef}
                        onChange={(e) => setPayRef(e.target.value)}
                        placeholder={payMode === "cash" ? "Optional receipt ref" : "UTR / UPI Ref #"}
                        className="lp-input mt-1 !min-h-[38px] !py-1.5 text-xs"
                      />
                    </label>
                    <label className="lp-label block text-xs">
                      Notes (optional)
                      <input
                        type="text"
                        value={payNotes}
                        onChange={(e) => setPayNotes(e.target.value)}
                        placeholder="e.g., Received via GPay"
                        className="lp-input mt-1 !min-h-[38px] !py-1.5 text-xs"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={busy !== null}
                      className="lp-btn lp-btn-primary lp-btn-sm !min-h-[38px] !px-4 !text-xs"
                    >
                      <BusyButtonContent
                        busy={busy === "record_payment"}
                        idleLabel="Record Payment"
                        busyLabel="Recording..."
                      />
                    </button>
                  </div>
                </form>
              </section>
            </div>

            {/* Receipt History */}
            <section className="lp-card overflow-hidden">
              <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
                <h2 className="font-display text-lg font-semibold">
                  Ledger Receipts ({data.ledgerEntries.length})
                </h2>
              </div>
              {data.ledgerEntries.length === 0 ? (
                <p className="p-5 text-xs text-[var(--ink-muted)]">
                  No payments recorded for this user yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {data.ledgerEntries.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-semibold text-[var(--ink-primary)]">
                          {entry.receiptNo} · {formatInrFromPaise(entry.amountPaise)}
                        </p>
                        <p className="mt-0.5 text-[var(--ink-muted)]">
                          {entry.mode.toUpperCase()}
                          {entry.transactionRef ? ` · Ref: ${entry.transactionRef}` : ""} ·{" "}
                          {entry.receivedOn}
                          {entry.notes ? ` · ${entry.notes}` : ""}
                        </p>
                        {entry.voidReason ? (
                          <p className="mt-0.5 text-[#b43c3c]">Voided: {entry.voidReason}</p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge label={entry.status} />
                        {entry.status !== "voided" ? (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => {
                              setVoidEntryId(entry.id);
                              setVoidReason("");
                            }}
                            className="text-xs font-semibold text-[#b43c3c] hover:underline"
                          >
                            Void
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )
      ) : null}

      {/* TAB 3: MATCHES & SUGGESTIONS */}
      {tab === "matches" ? (
        !data.caseInfo ? (
          <section className="lp-card p-6 text-sm text-[var(--ink-secondary)]">
            Matches will appear once this user submits their Biodata and is verified.
          </section>
        ) : (
          <div className="space-y-4">
            {/* Mutual Matches */}
            <section className="lp-card overflow-hidden">
              <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
                <h2 className="font-display text-lg font-semibold">
                  Mutual Matches ({data.matches.mutualMatches.length})
                </h2>
              </div>
              {data.matches.mutualMatches.length === 0 ? (
                <p className="p-5 text-xs text-[var(--ink-muted)]">No mutual matches yet.</p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {data.matches.mutualMatches.map((m) => (
                    <div
                      key={m.introductionId}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[var(--ink-primary)]">{m.otherName}</p>
                        <p className="font-mono text-[11px] text-[var(--accent-gold-text)]">
                          {m.otherRefCode}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge label={m.status} />
                        {m.otherAccountId ? (
                          <Link
                            href={`/admin/users/${encodeURIComponent(m.otherAccountId)}`}
                            className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[30px] !px-2.5 !text-[11px]"
                          >
                            Open Profile
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Suggestions Sent / Received */}
            <section className="lp-card overflow-hidden">
              <div className="border-b border-[var(--border-subtle)] px-5 py-3.5">
                <h2 className="font-display text-lg font-semibold">
                  Match Suggestions &amp; Interests ({data.matches.suggestions.length})
                </h2>
              </div>
              {data.matches.suggestions.length === 0 ? (
                <p className="p-5 text-xs text-[var(--ink-muted)]">
                  No suggestions sent or responded to yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {data.matches.suggestions.map((s) => (
                    <div
                      key={s.suggestionId}
                      className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[var(--ink-primary)]">
                          {s.candidateName}{" "}
                          <span className="font-mono text-[11px] text-[var(--accent-gold-text)]">
                            ({s.candidateRefCode})
                          </span>
                        </p>
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          Score: {Math.round(s.score)}% · {formatIstDateTime(s.updatedAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusBadge label={s.status} />
                        {s.candidateAccountId ? (
                          <Link
                            href={`/admin/users/${encodeURIComponent(s.candidateAccountId)}`}
                            className="lp-btn lp-btn-quiet lp-btn-sm !min-h-[30px] !px-2.5 !text-[11px]"
                          >
                            Open Profile
                          </Link>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Ranked Compatible Candidates */}
            <section className="lp-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
                <div>
                  <h2 className="font-display text-lg font-semibold">
                    Recommended Compatible Profiles ({data.matches.candidates.length})
                  </h2>
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    Ranked automatically by preferences, age, location &amp; horoscope compatibility.
                  </p>
                </div>
              </div>
              {!isVerified ? (
                <div className="flex items-center gap-2 p-5 text-xs text-[var(--ink-secondary)]">
                  <ShieldAlert className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
                  <span>Verify &amp; activate this user first to run matchmaking suggestions.</span>
                </div>
              ) : data.matches.candidates.length === 0 ? (
                <p className="p-5 text-xs text-[var(--ink-muted)]">
                  No eligible opposite-gender verified profiles match yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--border-subtle)]">
                  {data.matches.candidates.map((c) => (
                    <div
                      key={c.candidateProfileId}
                      className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--ink-primary)]">
                          {c.subjectName}{" "}
                          <span className="font-mono text-[11px] text-[var(--accent-gold-text)]">
                            ({c.refCode})
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                          {c.ageYears ? `${c.ageYears} yrs` : "—"}
                          {c.heightCm ? ` · ${c.heightCm} cm` : ""}
                          {c.educationSummary ? ` · ${c.educationSummary}` : ""}
                          {c.occupationSummary ? ` · ${c.occupationSummary}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="rounded-full bg-[var(--accent-gold-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold-text)] tabular-nums">
                          {c.score}% match
                        </span>
                        {c.alreadySuggested ? (
                          <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                            Suggested
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy !== null}
                            onClick={() => void suggestMatch(c.candidateProfileId)}
                            className="lp-btn lp-btn-primary lp-btn-sm !min-h-[30px] !px-3 !text-[11px]"
                          >
                            Suggest Match
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )
      ) : null}

      {/* Request Changes Modal */}
      {changesOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Request biodata changes"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setChangesOpen(false);
              void reviewProfile("request_changes", changesNote);
            }}
            className="lp-card w-full max-w-md space-y-4 p-6"
          >
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Request Changes — {displayName}
            </h2>
            <label className="lp-label block text-xs">
              Note for User
              <textarea
                required
                rows={3}
                placeholder="e.g., Please upload a clearer photo and double-check Gotra details"
                value={changesNote}
                onChange={(e) => setChangesNote(e.target.value)}
                className="lp-input mt-1.5"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setChangesOpen(false)}
                className="lp-btn-quiet px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="lp-btn-primary px-4 py-2 text-xs">
                Send Request
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Void Receipt Modal */}
      {voidEntryId ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Void payment receipt"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form onSubmit={(e) => void voidLedgerEntry(e)} className="lp-card w-full max-w-md space-y-4 p-6">
            <h2 className="font-display text-xl font-semibold text-[#303039]">Void Receipt</h2>
            <label className="lp-label block text-xs">
              Reason for voiding *
              <textarea
                required
                minLength={4}
                rows={3}
                placeholder="e.g., Duplicate entry or incorrect amount"
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                className="lp-input mt-1.5"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidEntryId(null)}
                className="lp-btn-quiet px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy !== null}
                className="rounded-xl bg-[#b43c3c] px-4 py-2 text-xs font-semibold text-white hover:bg-[#992f2f]"
              >
                Confirm Void
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <PhotoLightbox
        images={data.photos.map((ph, idx) => ({
          src: ph.previewUrl,
          alt: `${displayName} photo ${idx + 1}`,
          caption: `${displayName} · ${ph.moderationStatus} · ${ph.width}×${ph.height}`,
        }))}
        initialIndex={lightboxIdx}
        onClose={() => setLightboxIdx(null)}
      />
    </div>
  );
}
