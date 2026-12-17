"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Search } from "lucide-react";
import type { AdminUserProfileItem } from "@/lib/contracts";
import { apiRequest, formatInrFromPaise } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { EmptyStateCard, StatusBadge } from "./UiPrimitives";

interface UsersResponse {
  items: AdminUserProfileItem[];
  total: number;
  page: number;
  pageSize: number;
}

const VERIFIED_STATES = new Set([
  "Active",
  "MatchSuggested",
  "MemberInterested",
  "CounterpartyFlagged",
  "BothConsented",
  "MeetingScheduled",
]);

function displayCaseLabel(state: string | null, closedOutcome?: string | null): string {
  if (!state) return "No Biodata";
  if (VERIFIED_STATES.has(state)) return "Verified & Active";
  if (state === "Closed") {
    if (closedOutcome === "Matched") return "Matched";
    if (closedOutcome === "Withdrawn") return "Withdrawn";
    return "Rejected";
  }
  return "Pending Verification";
}

export function AdminUsersClient({
  initialData,
  initialApprovalFilter = "all",
}: {
  csrfToken: string;
  initialData: UsersResponse;
  initialApprovalFilter?: "all" | "pending" | "approved" | "rejected" | "no_profile";
}) {
  const router = useRouter();
  const { pushToast } = useAppShell();
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [approvalFilter, setApprovalFilter] = useState<
    "all" | "pending" | "approved" | "rejected" | "no_profile"
  >(initialApprovalFilter);
  const [loading, setLoading] = useState(false);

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

  const totalPages = Math.max(1, Math.ceil(data.total / data.pageSize));

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="space-y-3 border-b border-[var(--border-subtle)] pb-4 sm:space-y-4 sm:pb-5">
        <div>
          <p className="lp-eyebrow">Directory &amp; Verification</p>
          <h1 className="mt-0.5 !text-2xl sm:mt-1 sm:!text-3xl">Users &amp; Profiles</h1>
          <p className="mt-1 text-xs text-[var(--ink-secondary)] sm:text-sm">
            Click any user to view their full biodata, moderate photos, record payments, verify
            their profile, and manage matches.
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
              placeholder="Search name, email, phone, or Matrimony ID..."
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
            aria-label="Filter by verification status"
            className="lp-input !mt-0"
          >
            <option value="all">All Verification States</option>
            <option value="pending">Pending Verification</option>
            <option value="approved">Verified &amp; Active</option>
            <option value="rejected">Rejected</option>
            <option value="no_profile">No Biodata Submitted</option>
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
              const href = `/admin/users/${encodeURIComponent(item.accountId)}`;
              return (
                <article
                  key={`m:${item.accountId}:${item.profileId ?? "none"}`}
                  onClick={() => router.push(href)}
                  className="cursor-pointer space-y-2.5 p-4 text-xs transition hover:bg-[var(--bg-surface-subtle)]/40"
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
                    <StatusBadge label={displayCaseLabel(item.caseState, item.closedOutcome)} />
                  </div>

                  <div className="space-y-0.5 text-[11px] text-[var(--ink-secondary)]">
                    <p className="font-medium text-[var(--ink-primary)] tabular-nums">
                      {item.phoneE164 ?? item.phoneMasked}
                    </p>
                    {item.email ? (
                      <p className="truncate text-[var(--ink-muted)]">{item.email}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
                    <div className="text-[11px]">
                      {item.caseId ? (
                        <>
                          <span className="font-semibold text-[var(--ink-primary)] tabular-nums">
                            {item.paymentStatus} · {formatInrFromPaise(item.amountPaidPaise)}
                          </span>
                          <span className="text-[var(--ink-muted)]">
                            {" "}
                            / Pending {formatInrFromPaise(item.amountPendingPaise)}
                          </span>
                        </>
                      ) : (
                        <span className="text-[var(--ink-muted)]">No biodata submitted yet</span>
                      )}
                    </div>

                    <Link
                      href={href}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--ink-primary)] px-3 py-1 text-[11px] font-medium text-white"
                    >
                      <span>Open</span>
                      <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </Link>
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
                    User &amp; Matrimony ID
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
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">
                    Workspace
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {data.items.map((item) => {
                  const profileType =
                    item.gender === "female" ? "Bride" : item.gender === "male" ? "Groom" : "—";
                  const href = `/admin/users/${encodeURIComponent(item.accountId)}`;

                  return (
                    <tr
                      key={`${item.accountId}:${item.profileId ?? "none"}`}
                      onClick={() => router.push(href)}
                      className="cursor-pointer align-middle transition-colors hover:bg-[var(--bg-surface-subtle)]/40"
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
                          <div>
                            <p className="text-xs font-semibold text-[var(--ink-primary)] tabular-nums">
                              {item.paymentStatus} · {formatInrFromPaise(item.amountPaidPaise)}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[var(--ink-muted)] tabular-nums">
                              Pending: {formatInrFromPaise(item.amountPendingPaise)}
                            </p>
                          </div>
                        ) : (
                          <span className="text-[var(--ink-muted)]">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge label={displayCaseLabel(item.caseState, item.closedOutcome)} />
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <Link
                          href={href}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] transition hover:border-[var(--ink-primary)]"
                        >
                          <span>Open</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-4 py-3 text-xs text-[var(--ink-secondary)]">
            <span>
              {loading
                ? "Refreshing..."
                : `Showing page ${data.page} of ${totalPages} (${data.total} total)`}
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
    </div>
  );
}
