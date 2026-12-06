"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Check, Eye, Pencil, Search, ShieldOff, ShieldCheck, X } from "lucide-react";
import type { AdminUserProfileItem } from "@/lib/contracts";
import { apiRequest, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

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

  // Edit permitted profile modal
  const [editTarget, setEditTarget] = useState<AdminUserProfileItem | null>(null);
  const [editEdu, setEditEdu] = useState("");
  const [editOcc, setEditOcc] = useState("");
  const [editShowcase, setEditShowcase] = useState(false);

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

  const reviewProfile = async (caseId: string, decision: "approve" | "reject") => {
    setBusyId(caseId);
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: {
          action: "review_profile",
          caseId,
          decision,
          reason: decision === "reject" ? "Does not meet profile verification criteria" : undefined,
        },
      });
      pushToast(`Profile ${decision === "approve" ? "approved" : "rejected"}.`, "success");
      await loadList(data.page);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update profile state.", "error");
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

  const openEditModal = (item: AdminUserProfileItem) => {
    setEditTarget(item);
    setEditEdu(item.educationSummary ?? "");
    setEditOcc(item.occupationSummary ?? "");
    setEditShowcase(item.showcasePublic);
  };

  const saveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTarget?.profileId) return;
    setBusyId(editTarget.profileId);
    try {
      await apiRequest("/api/admin/users", {
        method: "POST",
        csrfToken,
        body: {
          action: "edit_profile",
          profileId: editTarget.profileId,
          educationSummary: editEdu || null,
          occupationSummary: editOcc || null,
          showcasePublic: editShowcase,
        },
      });
      pushToast("Permitted profile fields updated.", "success");
      setEditTarget(null);
      await loadList(data.page);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save profile changes.", "error");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div className="space-y-6">
      <header className="lp-card p-6 sm:p-8">
        <p className="lp-eyebrow">Directory &amp; Approvals</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-[#303039]">
          Users &amp; Matrimonial Profiles
        </h1>
        <p className="mt-1 text-sm text-[#69686A]">
          Search members, inspect full biodata and uploaded photos, edit permitted profile fields,
          activate/suspend accounts, and approve or reject profiles.
        </p>

        <form onSubmit={handleSearch} className="mt-5 grid gap-3 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#69686A]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, or ref code..."
              className="lp-input pl-9"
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
            className="lp-input"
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
            className="lp-input"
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
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#E6E1D3] bg-[#F1EFE4] text-[#303039]">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Member Account
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Profile &amp; Biodata
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Photos
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E1D3]">
                {data.items.map((item) => {
                  const canApproveOrReject =
                    item.caseId &&
                    item.caseState &&
                    item.caseState !== "Closed" &&
                    !["Active", "MatchSuggested", "MemberInterested", "BothConsented"].includes(
                      item.caseState,
                    );

                  return (
                    <tr key={`${item.accountId}:${item.profileId ?? "none"}`} className="align-top">
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-[#303039]">{item.fullName}</p>
                        <p className="text-[#69686A]">{item.email ?? "No email"}</p>
                        <p className="text-[#69686A]">{item.phoneMasked}</p>
                        <p className="mt-1 text-[11px] text-[#69686A]">
                          Joined {formatIstDateTime(item.accountCreatedAt)}
                        </p>
                      </td>

                      <td className="px-4 py-3.5">
                        {item.profileId ? (
                          <div>
                            <p className="font-semibold text-[#303039]">
                              {item.subjectName}{" "}
                              <span className="font-normal text-[#69686A]">
                                ({item.gender}, {item.relationship})
                              </span>
                            </p>
                            {item.refCode ? (
                              <p className="font-mono text-[11px] text-[#8E7735]">{item.refCode}</p>
                            ) : null}
                            <p className="mt-1 text-[#69686A]">
                              {[item.educationSummary, item.occupationSummary]
                                .filter(Boolean)
                                .join(" · ") || "Education/occupation pending"}
                            </p>
                            {item.showcasePublic ? (
                              <span className="mt-1 inline-block rounded-full border border-[#DED1A3] bg-[#F1EFE4] px-2 py-0.5 text-[10px] font-medium text-[#303039]">
                                Public Showcase Opt-In
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[#69686A]">No profile submitted yet</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 space-y-1.5">
                        <div>
                          <StatusBadge label={item.accountStatus} />
                        </div>
                        {item.caseState ? (
                          <div>
                            <StatusBadge label={item.caseState} />
                          </div>
                        ) : null}
                      </td>

                      <td className="px-4 py-3.5">
                        {item.primaryPhotoPreviewUrl ? (
                          <div className="flex items-center gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.primaryPhotoPreviewUrl}
                              alt={`Profile thumbnail for ${item.subjectName ?? item.fullName}`}
                              className="h-10 w-10 rounded-full border border-[#DED1A3] object-cover"
                            />
                            <span className="text-[#69686A]">
                              {item.approvedPhotoCount}/{item.photoCount}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#69686A]">{item.photoCount} photo(s)</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {item.profileId ? (
                            <>
                              <button
                                type="button"
                                disabled={busyId === item.profileId}
                                onClick={() => void openBiodata(item.profileId!)}
                                className="lp-btn-quiet px-2.5 py-1 text-[11px]"
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                <span>Biodata</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="lp-btn-quiet px-2.5 py-1 text-[11px]"
                              >
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                                <span>Edit</span>
                              </button>
                            </>
                          ) : null}

                          {item.caseId ? (
                            <Link
                              href={`/admin/cases/${encodeURIComponent(item.caseId)}`}
                              className="lp-btn-quiet px-2.5 py-1 text-[11px]"
                            >
                              Case
                            </Link>
                          ) : null}

                          {canApproveOrReject && item.caseId ? (
                            <>
                              <button
                                type="button"
                                disabled={busyId === item.caseId}
                                onClick={() => void reviewProfile(item.caseId!, "approve")}
                                className="inline-flex items-center gap-1 rounded-full bg-[#2E7D4F] px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                              >
                                <Check className="h-3 w-3" aria-hidden="true" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                disabled={busyId === item.caseId}
                                onClick={() => void reviewProfile(item.caseId!, "reject")}
                                className="inline-flex items-center gap-1 rounded-full bg-[#B43C3C] px-2.5 py-1 text-[11px] font-medium text-white disabled:opacity-50"
                              >
                                <X className="h-3 w-3" aria-hidden="true" />
                                <span>Reject</span>
                              </button>
                            </>
                          ) : null}

                          {item.accountStatus === "active" ? (
                            <button
                              type="button"
                              disabled={busyId === item.accountId}
                              onClick={() => void toggleAccountStatus(item.accountId, "suspended")}
                              className="inline-flex items-center gap-1 rounded-full border border-[#B43C3C]/40 px-2.5 py-1 text-[11px] font-medium text-[#B43C3C] hover:bg-[#FDF2F2]"
                            >
                              <ShieldOff className="h-3 w-3" aria-hidden="true" />
                              <span>Suspend</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === item.accountId}
                              onClick={() => void toggleAccountStatus(item.accountId, "active")}
                              className="inline-flex items-center gap-1 rounded-full border border-[#2E7D4F]/40 px-2.5 py-1 text-[11px] font-medium text-[#2E7D4F]"
                            >
                              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                              <span>Activate</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[#E6E1D3] bg-[#F1EFE4] px-4 py-3 text-xs text-[#69686A]">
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

      {editTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit Permitted Profile Information"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#303039]/40 p-4 backdrop-blur-xs"
        >
          <form onSubmit={(e) => void saveEdit(e)} className="lp-card w-full max-w-md space-y-4 p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Edit Permitted Profile Details
            </h2>
            <p className="text-xs text-[#69686A]">
              Updating summary details for {editTarget.subjectName}.
            </p>
            <div>
              <label htmlFor="admin-edit-edu" className="lp-label">
                Education Summary
              </label>
              <input
                id="admin-edit-edu"
                type="text"
                maxLength={180}
                value={editEdu}
                onChange={(e) => setEditEdu(e.target.value)}
                className="lp-input mt-1.5"
              />
            </div>
            <div>
              <label htmlFor="admin-edit-occ" className="lp-label">
                Occupation Summary
              </label>
              <input
                id="admin-edit-occ"
                type="text"
                maxLength={180}
                value={editOcc}
                onChange={(e) => setEditOcc(e.target.value)}
                className="lp-input mt-1.5"
              />
            </div>
            <label className="flex items-start gap-2.5 rounded-xl border border-[#E6E1D3] bg-[#F1EFE4] p-3 text-xs text-[#303039]">
              <input
                type="checkbox"
                checked={editShowcase}
                onChange={(e) => setEditShowcase(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#ED3982]"
              />
              <span>Allow appearance in Featured Matches showcase (requires member opt-in / consent)</span>
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="lp-btn-quiet px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId === editTarget.profileId}
                className="lp-btn-primary px-5 py-2 text-xs"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
