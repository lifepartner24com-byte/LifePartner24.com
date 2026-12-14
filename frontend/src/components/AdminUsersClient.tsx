"use client";

import { useState, type FormEvent } from "react";
import { Search, X } from "lucide-react";
import type { AdminUserProfileItem } from "@/lib/contracts";
import { apiRequest, formatInrFromPaise } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard } from "./UiPrimitives";

interface UsersResponse {
  items: AdminUserProfileItem[];
  total: number;
  page: number;
  pageSize: number;
}

interface BiodataDetail {
  profile: {
    id: string;
    subjectName: string;
    gender: string;
    relationship: string;
    dobIso: string;
    maritalStatus: string;
    heightCm: number | null;
    diet: string | null;
    educationSummary: string | null;
    occupationSummary: string | null;
    showcasePublic: boolean;
    isMatchable: boolean;
    currentCaseId: string | null;
  };
  account: {
    id: string;
    fullName: string;
    email: string | null;
    phone: string;
    status: string;
  } | null;
  biodata: {
    fullName: string | null;
    designation: string | null;
    employer: string | null;
    institution: string | null;
    annualIncome: string | null;
    gotra: string | null;
    nakshatra: string | null;
    rashi: string | null;
    churchDiocese: string | null;
    family: Record<string, string> | null;
  } | null;
  preferences: {
    ageMin: number;
    ageMax: number;
    heightMinCm: number | null;
    heightMaxCm: number | null;
    maritalStatusList: string[];
    dietList: string[];
    notes: string | null;
  } | null;
  photos: Array<{
    id: string;
    moderationStatus: string;
    isPrimary: boolean;
    previewUrl: string;
  }>;
}

export function AdminUsersClient({
  csrfToken,
  initialData,
  initialApprovalFilter = "all",
}: {
  csrfToken: string;
  initialData: UsersResponse;
  initialApprovalFilter?: "all" | "pending" | "approved" | "rejected" | "no_profile";
}) {
  const { pushToast } = useAppShell();
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [approvalFilter, setApprovalFilter] = useState<
    "all" | "pending" | "approved" | "rejected" | "no_profile"
  >(initialApprovalFilter);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Biodata detail modal
  const [detail, setDetail] = useState<BiodataDetail | null>(null);

  // Payment & Accept modal
  const [paymentTarget, setPaymentTarget] = useState<AdminUserProfileItem | null>(null);
  const [feeRupees, setFeeRupees] = useState("5000");
  const [paidRupees, setPaidRupees] = useState("0");

  // Request changes modal
  const [changesTarget, setChangesTarget] = useState<AdminUserProfileItem | null>(null);
  const [changesNote, setChangesNote] = useState("");

  // Manage member modal
  const [manageTarget, setManageTarget] = useState<AdminUserProfileItem | null>(null);

  const loadList = async (
    nextPage = 1,
    nextSearch = search,
    nextStatus = statusFilter,
    nextApproval = approvalFilter,
  ) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(nextPage),
        pageSize: String(data.pageSize),
        search: nextSearch,
        status: nextStatus,
        approval: nextApproval,
      });
      const res = await apiRequest<UsersResponse>(`/api/admin/users?${params.toString()}`);
      setData(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not load users.", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    void loadList(1);
  };

  const toggleAccountStatus = async (accountId: string, nextStatus: "active" | "suspended") => {
    setBusyId(accountId);
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: { action: "set_account_status", accountId, status: nextStatus },
      });
      pushToast(
        nextStatus === "suspended" ? "User account suspended." : "User account reactivated.",
        "success",
      );
      await loadList(data.page);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update account.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const reviewProfile = async (
    caseId: string,
    decision: "approve" | "reject" | "request_changes",
    customReason?: string,
  ) => {
    setBusyId(caseId);
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: {
          action: "review_profile",
          caseId,
          decision,
          reason:
            customReason ??
            (decision === "reject" ? "Does not meet profile verification criteria" : undefined),
        },
      });
      const label =
        decision === "approve"
          ? "Profile approved."
          : decision === "request_changes"
            ? "Changes requested — user notified."
            : "Profile rejected.";
      pushToast(label, "success");
      await loadList(data.page);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update profile state.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const openPaymentModal = (item: AdminUserProfileItem) => {
    setPaymentTarget(item);
    setFeeRupees(String(Math.round((item.feeTotalPaise || 500000) / 100)));
    setPaidRupees(String(Math.round((item.amountPaidPaise || 0) / 100)));
  };

  const submitPayment = async (processAction: "save" | "accept" | "reject") => {
    if (!paymentTarget?.caseId) return;
    setBusyId(paymentTarget.caseId);
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: {
          action: "update_payment",
          caseId: paymentTarget.caseId,
          feeTotalPaise: Math.max(0, Math.round(Number(feeRupees || 0) * 100)),
          amountPaidPaise: Math.max(0, Math.round(Number(paidRupees || 0) * 100)),
          processAction,
        },
      });
      pushToast(
        processAction === "accept"
          ? "Payment verified & Biodata unlocked for user."
          : processAction === "reject"
            ? "Registration rejected."
            : "Payment details updated.",
        "success",
      );
      setPaymentTarget(null);
      await loadList(data.page);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update payment.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const openBiodata = async (profileId: string) => {
    setBusyId(profileId);
    try {
      const res = await apiRequest<BiodataDetail>(
        `/api/admin/users?profileId=${encodeURIComponent(profileId)}`,
      );
      setDetail(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not load biodata.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="space-y-3 border-b border-[var(--border-subtle)] pb-4 sm:space-y-4 sm:pb-5">
        <div>
          <p className="lp-eyebrow">Directory &amp; Approvals</p>
          <h1 className="mt-0.5 !text-2xl sm:mt-1 sm:!text-3xl">Users &amp; Matrimonial Profiles</h1>
          <p className="mt-1 text-xs text-[var(--ink-secondary)] sm:text-sm">
            Search members, inspect biodata and photos, edit permitted fields, or approve profiles.
          </p>
        </div>

        <form onSubmit={handleSearch} className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <div className="relative col-span-2">
            <Search
              className="pointer-events-none absolute top-3.5 left-3.5 h-4 w-4 text-[var(--ink-muted)]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, or ref code..."
              className="lp-input !mt-0 pl-10 text-xs sm:text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              const v = e.target.value as typeof statusFilter;
              setStatusFilter(v);
              void loadList(1, search, v, approvalFilter);
            }}
            aria-label="Filter by account status"
            className="lp-input !mt-0"
          >
            <option value="all">All Account Statuses</option>
            <option value="active">Active Accounts</option>
            <option value="suspended">Suspended Accounts</option>
          </select>
          <select
            value={approvalFilter}
            onChange={(e) => {
              const v = e.target.value as typeof approvalFilter;
              setApprovalFilter(v);
              void loadList(1, search, statusFilter, v);
            }}
            aria-label="Filter by profile approval"
            className="lp-input !mt-0"
          >
            <option value="all">All Profile States</option>
            <option value="pending">Pending Approval</option>
            <option value="approved">Approved / Active</option>
            <option value="rejected">Rejected</option>
            <option value="no_profile">No Profile Submitted</option>
          </select>
        </form>
      </header>

      {data.items.length === 0 ? (
        <EmptyStateCard
          title="No matching users found"
          description="Try clearing your search query or changing the status filters."
        />
      ) : (
        <div className="lp-card overflow-hidden">
          {/* Mobile cards */}
          <div className="divide-y divide-[var(--border-subtle)] md:hidden">
            {data.items.map((item) => {
              const profileType =
                item.gender === "female" ? "Bride" : item.gender === "male" ? "Groom" : "—";
              return (
                <article
                  key={`m:${item.accountId}:${item.profileId ?? "none"}`}
                  className="space-y-2.5 p-4 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--ink-primary)]">
                        {item.subjectName ?? item.fullName}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[11px] font-medium text-[var(--accent-gold-text)]">
                        {item.refCode ?? item.accountId.slice(0, 8)}
                        {profileType !== "—" ? ` · ${profileType}` : ""}
                        {item.relationship ? ` · ${item.relationship}` : ""}
                      </p>
                    </div>
                    {item.caseState ? (
                      <span className="shrink-0 rounded-lg bg-[var(--bg-surface-subtle)] px-2 py-0.5 text-[10px] font-semibold text-[var(--ink-secondary)]">
                        {item.caseState}
                      </span>
                    ) : null}
                  </div>

                  <div className="space-y-0.5 text-[11px] text-[var(--ink-secondary)]">
                    <p className="font-medium text-[var(--ink-primary)] tabular-nums">
                      {item.phoneE164 ?? item.phoneMasked}
                    </p>
                    {item.email ? <p className="truncate text-[var(--ink-muted)]">{item.email}</p> : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                    <div className="text-[11px]">
                      {item.caseId ? (
                        <button
                          type="button"
                          onClick={() => openPaymentModal(item)}
                          className="text-left"
                        >
                          <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                            {item.paymentStatus} · {formatInrFromPaise(item.amountPaidPaise)}
                          </span>
                          <span className="text-[var(--ink-muted)]">
                            {" "}
                            / Pending {formatInrFromPaise(item.amountPendingPaise)}
                          </span>
                        </button>
                      ) : (
                        <span className="text-[var(--ink-muted)]">No profile submitted yet</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {item.caseId ? (
                        <button
                          type="button"
                          onClick={() => openPaymentModal(item)}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-primary)]"
                        >
                          Payment
                        </button>
                      ) : null}
                      {item.profileId ? (
                        <button
                          type="button"
                          disabled={busyId === item.profileId}
                          onClick={() => void openBiodata(item.profileId!)}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] disabled:opacity-50"
                        >
                          Biodata
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setManageTarget(item)}
                        className="rounded-lg bg-[var(--ink-primary)] px-2.5 py-1 text-[11px] font-medium text-white"
                      >
                        Manage
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] text-[var(--ink-primary)]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    User ID &amp; Name
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Mobile &amp; For
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Profile Type
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Payment (Paid / Pending)
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Biodata &amp; Status
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.items.map((item) => {
                  const profileType =
                    item.gender === "female" ? "Bride" : item.gender === "male" ? "Groom" : "—";

                  return (
                    <tr
                      key={`${item.accountId}:${item.profileId ?? "none"}`}
                      className="align-middle transition-colors hover:bg-[var(--bg-surface-subtle)]/35"
                    >
                      <td className="px-4 py-3">
                        <p className="font-semibold text-[var(--ink-primary)]">
                          {item.subjectName ?? item.fullName}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                          <span className="font-mono font-medium text-[var(--accent-gold-text)]">
                            {item.refCode ?? item.accountId.slice(0, 8)}
                          </span>
                          {item.email ? <span>· {item.email}</span> : null}
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-medium text-[var(--ink-primary)] tabular-nums">
                          {item.phoneE164 ?? item.phoneMasked}
                        </p>
                        <p className="mt-0.5 text-[11px] capitalize text-[var(--ink-muted)]">
                          {item.relationship ?? "—"}
                        </p>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-medium text-[var(--ink-primary)]">{profileType}</span>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        {item.caseId ? (
                          <button
                            type="button"
                            onClick={() => openPaymentModal(item)}
                            className="text-left group"
                            title="Update payment & accept"
                          >
                            <p className="text-xs font-semibold text-[var(--ink-primary)] tabular-nums group-hover:underline">
                              {item.paymentStatus} · {formatInrFromPaise(item.amountPaidPaise)}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--ink-muted)] tabular-nums">
                              Pending: {formatInrFromPaise(item.amountPendingPaise)}
                            </p>
                          </button>
                        ) : (
                          <span className="text-[var(--ink-muted)]">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-xs font-medium text-[var(--ink-primary)]">
                          {item.biodataSubmitted ? "Submitted" : "Not Submitted"}
                        </p>
                        {item.caseState ? (
                          <p className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
                            {item.caseState}
                          </p>
                        ) : null}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-3 text-xs">
                          {item.caseId ? (
                            <button
                              type="button"
                              onClick={() => openPaymentModal(item)}
                              className="font-medium text-[var(--ink-primary)] underline-offset-4 hover:underline"
                            >
                              Payment
                            </button>
                          ) : null}

                          {item.profileId ? (
                            <button
                              type="button"
                              disabled={busyId === item.profileId}
                              onClick={() => void openBiodata(item.profileId!)}
                              className="font-medium text-[var(--ink-secondary)] underline-offset-4 hover:text-[var(--ink-primary)] hover:underline disabled:opacity-50"
                            >
                              Biodata
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => setManageTarget(item)}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:border-[var(--ink-primary)]"
                          >
                            Manage
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-3 text-xs text-[var(--ink-secondary)]">
            <span>
              {loading ? "Refreshing..." : `Showing page ${data.page} of ${totalPages} (${data.total} total)`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={data.page <= 1 || loading}
                onClick={() => void loadList(data.page - 1)}
                className="lp-btn-quiet px-3 py-1 text-xs disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={data.page >= totalPages || loading}
                onClick={() => void loadList(data.page + 1)}
                className="lp-btn-quiet px-3 py-1 text-xs disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {detail ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Member Biodata Inspection"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#303039]/40 p-4 backdrop-blur-xs"
        >
          <div className="lp-card max-h-[85vh] w-full max-w-2xl overflow-y-auto p-6 sm:p-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="lp-eyebrow">Full Biodata Record</p>
                <h2 className="mt-1 font-display text-2xl font-semibold text-[#303039]">
                  {detail.profile.subjectName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDetail(null)}
                aria-label="Close biodata dialog"
                className="lp-btn-quiet p-2"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid gap-3 rounded-xl border border-[#E6E1D3] bg-[#F1EFE4] p-4 text-xs sm:grid-cols-2">
              <div>
                <span className="text-[#69686A]">Account Owner</span>
                <p className="font-semibold text-[#303039]">{detail.account?.fullName ?? "—"}</p>
              </div>
              <div>
                <span className="text-[#69686A]">Phone / Email</span>
                <p className="font-semibold text-[#303039]">
                  {detail.account?.phone ?? "—"} {detail.account?.email ? `· ${detail.account.email}` : ""}
                </p>
              </div>
              <div>
                <span className="text-[#69686A]">DOB / Gender / Marital Status</span>
                <p className="font-semibold text-[#303039]">
                  {detail.profile.dobIso} · {detail.profile.gender} · {detail.profile.maritalStatus}
                </p>
              </div>
              <div>
                <span className="text-[#69686A]">Education / Occupation</span>
                <p className="font-semibold text-[#303039]">
                  {detail.profile.educationSummary ?? "—"} / {detail.profile.occupationSummary ?? "—"}
                </p>
              </div>
            </div>

            {detail.biodata ? (
              <div className="mt-4 grid gap-3 rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-4 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-[#69686A]">Designation &amp; Employer</span>
                  <p className="font-semibold text-[#303039]">
                    {detail.biodata.designation ?? "—"} · {detail.biodata.employer ?? "—"}
                  </p>
                </div>
                <div>
                  <span className="text-[#69686A]">Institution</span>
                  <p className="font-semibold text-[#303039]">{detail.biodata.institution ?? "—"}</p>
                </div>
                <div>
                  <span className="text-[#69686A]">Annual Income</span>
                  <p className="font-semibold text-[#303039]">{detail.biodata.annualIncome ?? "—"}</p>
                </div>
                <div>
                  <span className="text-[#69686A]">Gotra / Nakshatra / Rashi</span>
                  <p className="font-semibold text-[#303039]">
                    {[detail.biodata.gotra, detail.biodata.nakshatra, detail.biodata.rashi]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </p>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-xs text-[#69686A]">Stage 2 biodata has not been completed yet.</p>
            )}

            {detail.photos.length > 0 ? (
              <div className="mt-4">
                <p className="lp-label mb-2">Uploaded Photos</p>
                <div className="grid grid-cols-3 gap-3">
                  {detail.photos.map((ph) => (
                    <div key={ph.id} className="rounded-lg border border-[#E6E1D3] bg-[#FFFFFF] p-2 text-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ph.previewUrl}
                        alt={`Uploaded photo for ${detail.profile.subjectName}`}
                        className="h-24 w-full rounded object-cover"
                      />
                      <span className="mt-1 inline-block text-[10px] font-medium text-[#69686A]">
                        {ph.moderationStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {paymentTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Update payment and unlock biodata"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="lp-card w-full max-w-md space-y-4 p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Payment &amp; Registration — {paymentTarget.subjectName ?? paymentTarget.fullName}
            </h2>
            <p className="text-xs text-[var(--ink-secondary)]">
              Ref: <span className="font-mono font-semibold">{paymentTarget.refCode ?? "—"}</span>
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="lp-label">
                Registration Fee (₹)
                <input
                  type="number"
                  min={0}
                  value={feeRupees}
                  onChange={(e) => setFeeRupees(e.target.value)}
                  className="lp-input mt-1"
                />
              </label>
              <label className="lp-label">
                Amount Paid (₹)
                <input
                  type="number"
                  min={0}
                  value={paidRupees}
                  onChange={(e) => setPaidRupees(e.target.value)}
                  className="lp-input mt-1"
                />
              </label>
            </div>
            <p className="text-xs font-medium text-[var(--ink-secondary)] tabular-nums">
              Amount Pending: ₹
              {Math.max(0, Number(feeRupees || 0) - Number(paidRupees || 0)).toLocaleString("en-IN")}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPaymentTarget(null)}
                className="lp-btn-quiet px-3.5 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === paymentTarget.caseId}
                onClick={() => void submitPayment("save")}
                className="lp-btn-quiet px-3.5 py-2 text-xs"
              >
                Save Payment
              </button>
              <button
                type="button"
                disabled={busyId === paymentTarget.caseId}
                onClick={() => void submitPayment("accept")}
                className="lp-btn-primary px-4 py-2 text-xs"
              >
                Accept &amp; Unlock Biodata
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {changesTarget?.caseId ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Request biodata changes"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cid = changesTarget.caseId!;
              setChangesTarget(null);
              void reviewProfile(cid, "request_changes", changesNote);
            }}
            className="lp-card w-full max-w-md space-y-4 p-6"
          >
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Request Changes — {changesTarget.subjectName ?? changesTarget.fullName}
            </h2>
            <label className="lp-label block text-xs">
              Note for User
              <textarea
                required
                rows={3}
                placeholder="e.g., Please upload a clearer photo and add family details"
                value={changesNote}
                onChange={(e) => setChangesNote(e.target.value)}
                className="lp-input mt-1.5"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setChangesTarget(null)}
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

      {manageTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Manage member"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="lp-card w-full max-w-md space-y-5 p-6">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#303039]">
                  {manageTarget.subjectName ?? manageTarget.fullName}
                </h2>
                <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                  {manageTarget.refCode ?? manageTarget.accountId} · {manageTarget.caseState ?? "No Case"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManageTarget(null)}
                className="lp-btn-quiet px-3 py-1.5 text-xs"
              >
                Close
              </button>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)]">
              {manageTarget.caseId ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = manageTarget;
                    setManageTarget(null);
                    openPaymentModal(target);
                  }}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#8a6d1c] transition hover:bg-[#fbf6e8]"
                >
                  <span>Update Payment &amp; Accept</span>
                  <span className="font-medium opacity-80">
                    {manageTarget.paymentStatus} ({formatInrFromPaise(manageTarget.amountPaidPaise)})
                  </span>
                </button>
              ) : null}

              {manageTarget.profileId ? (
                <button
                  type="button"
                  onClick={() => {
                    const pid = manageTarget.profileId!;
                    setManageTarget(null);
                    void openBiodata(pid);
                  }}
                  className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[var(--ink-primary)] transition hover:bg-[var(--bg-surface-subtle)]"
                >
                  <span>View Biodata &amp; Photos</span>
                  <span className="font-medium text-[var(--ink-muted)]">
                    {manageTarget.biodataSubmitted ? "Submitted" : "Not Submitted"}
                  </span>
                </button>
              ) : null}

              {manageTarget.caseId &&
              manageTarget.caseState &&
              manageTarget.caseState !== "Closed" &&
              !["Active", "MatchSuggested", "MemberInterested", "BothConsented"].includes(
                manageTarget.caseState,
              ) ? (
                <>
                  <button
                    type="button"
                    disabled={busyId === manageTarget.caseId}
                    onClick={() => {
                      const cid = manageTarget.caseId!;
                      setManageTarget(null);
                      void reviewProfile(cid, "approve");
                    }}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#2e7d4f] transition hover:bg-[#eef8f2]"
                  >
                    <span>Approve Biodata</span>
                    <span className="font-medium opacity-80">Publish to matches</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === manageTarget.caseId}
                    onClick={() => {
                      const target = manageTarget;
                      setManageTarget(null);
                      setChangesTarget(target);
                      setChangesNote("");
                    }}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#92400e] transition hover:bg-[#fbf3e0]"
                  >
                    <span>Request Changes</span>
                    <span className="font-medium opacity-80">Notify user</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === manageTarget.caseId}
                    onClick={() => {
                      const cid = manageTarget.caseId!;
                      setManageTarget(null);
                      void reviewProfile(cid, "reject");
                    }}
                    className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-[#b43c3c] transition hover:bg-[#fdf2f2]"
                  >
                    <span>Reject</span>
                    <span className="font-medium opacity-80">Close case</span>
                  </button>
                </>
              ) : null}

              <button
                type="button"
                disabled={busyId === manageTarget.accountId}
                onClick={() => {
                  const aid = manageTarget.accountId;
                  const next = manageTarget.accountStatus === "active" ? "suspended" : "active";
                  setManageTarget(null);
                  void toggleAccountStatus(aid, next);
                }}
                className={`flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold transition ${
                  manageTarget.accountStatus === "active"
                    ? "text-[#b43c3c] hover:bg-[#fdf2f2]"
                    : "text-[#2e7d4f] hover:bg-[#eef8f2]"
                }`}
              >
                <span>
                  {manageTarget.accountStatus === "active" ? "Suspend Account" : "Activate Account"}
                </span>
                <span className="font-medium opacity-80">{manageTarget.accountStatus}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
