"use client";

import { useState, type FormEvent } from "react";
import type { getAdminOverview, RoleKey } from "@/server/dal";
import { apiRequest, formatInrFromPaise, formatIstDateTime } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { ConfirmModal } from "./ConfirmModal";
import { StatusBadge } from "./UiPrimitives";

type AdminOverview = ReturnType<typeof getAdminOverview>;
type AdminTab = "staff" | "plans" | "content" | "lookups" | "privacy" | "retention" | "audit";

export function DeskAdminClient({
  csrfToken,
  currentStaffId,
  initialData,
}: {
  csrfToken: string;
  currentStaffId: string;
  initialData: AdminOverview;
}) {
  const { pushToast } = useAppShell();
  const [tab, setTab] = useState<AdminTab>("staff");
  const [data, setData] = useState(initialData);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: number;
      at: number;
      actorType: string;
      action: string;
      entityType: string;
      entityId: string;
      outcome: string;
      afterHours: number;
    }>
  >([]);

  // Create Staff state
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedRole, setSelectedRole] = useState<RoleKey>("registration_desk");
  const [newStaffMfa, setNewStaffMfa] = useState<{
    totpUri: string;
    totpSecretBase32: string;
  } | null>(null);

  // Plan editor state
  const [planKey, setPlanKey] = useState("");
  const [planName, setPlanName] = useState("");
  const [planRupees, setPlanRupees] = useState("5000");
  const [planDays, setPlanDays] = useState("180");
  const [planInclusions, setPlanInclusions] = useState("Registration desk verification,Curated suggestions");
  const [planPublic, setPlanPublic] = useState(false);

  // Content About / FAQ / Story state
  const [aboutTitle, setAboutTitle] = useState(
    initialData.contentPages.find((p) => p.slug === "about")?.title ?? "About Lifepartner24",
  );
  const [aboutBody, setAboutBody] = useState(
    initialData.contentPages.find((p) => p.slug === "about")?.bodyMd ?? "",
  );
  const [aboutStatus, setAboutStatus] = useState<"draft" | "published">("draft");

  // Retention state
  const [previewRun, setPreviewRun] = useState<{
    runId: string;
    candidateCount: number;
  } | null>(null);
  const [executeModalOpen, setExecuteModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const reloadAdmin = async () => {
    const fresh = await apiRequest<AdminOverview>("/api/desk/admin");
    setData(fresh);
  };

  const loadAudit = async () => {
    setTab("audit");
    const res = await apiRequest<{ auditLogs: typeof auditLogs }>("/api/desk/admin?view=audit");
    setAuditLogs(res.auditLogs);
  };

  const createStaff = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiRequest<{ totpUri: string; totpSecretBase32: string }>(
        "/api/desk/admin",
        {
          method: "POST",
          csrfToken,
          body: {
            action: "create_staff",
            username,
            displayName,
            email,
            password,
            roleKeys: [selectedRole],
          },
        },
      );
      setNewStaffMfa(res);
      setUsername("");
      setDisplayName("");
      setEmail("");
      setPassword("");
      await reloadAdmin();
      pushToast("Staff user created with TOTP secret.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not create staff user.", "error");
    } finally {
      setBusy(false);
    }
  };

  const upsertPlan = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest("/api/desk/admin", {
        method: "POST",
        csrfToken,
        body: {
          action: "upsert_plan",
          key: planKey,
          name: planName,
          pricePaise: Math.round(Number(planRupees) * 100),
          validityDays: Number(planDays),
          inclusions: planInclusions
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          isPublic: planPublic,
          active: true,
        },
      });
      await reloadAdmin();
      pushToast("Plan saved.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save plan.", "error");
    } finally {
      setBusy(false);
    }
  };

  const upsertAbout = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest("/api/desk/admin", {
        method: "POST",
        csrfToken,
        body: {
          action: "upsert_content",
          slug: "about",
          locale: "en",
          title: aboutTitle,
          bodyMd: aboutBody,
          status: aboutStatus,
        },
      });
      await reloadAdmin();
      pushToast("About page saved.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save content.", "error");
    } finally {
      setBusy(false);
    }
  };

  const handlePrivacy = async (
    requestId: string,
    status: "in_progress" | "completed" | "rejected",
  ) => {
    setBusy(true);
    try {
      await apiRequest("/api/desk/admin", {
        method: "POST",
        csrfToken,
        body: { action: "handle_privacy_request", requestId, status },
      });
      await reloadAdmin();
      pushToast(`Privacy request marked ${status}.`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not update request.", "error");
    } finally {
      setBusy(false);
    }
  };

  const runRetentionPreview = async () => {
    setBusy(true);
    try {
      const res = await apiRequest<{ runId: string; candidateCount: number }>("/api/desk/admin", {
        method: "POST",
        csrfToken,
        body: { action: "retention_run", jobKey: "abandoned_drafts", mode: "preview" },
      });
      setPreviewRun(res);
      await reloadAdmin();
      pushToast(`Retention preview found ${res.candidateCount} abandoned draft(s).`, "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Preview failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  const executeRetention = async () => {
    if (!previewRun) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ affectedCount: number }>("/api/desk/admin", {
        method: "POST",
        csrfToken,
        body: {
          action: "retention_run",
          jobKey: "abandoned_drafts",
          mode: "execute",
          previewRunId: previewRun.runId,
          confirmText: "EXECUTE",
        },
      });
      setExecuteModalOpen(false);
      setPreviewRun(null);
      await reloadAdmin();
      pushToast(`Retention cleanup purged ${res.affectedCount} record(s).`, "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Execute failed.", "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
        <h1 className="font-display text-3xl font-semibold">Administration Console</h1>
        <p className="mt-1 text-xs text-[var(--ink-secondary)]">
          Manage staff roles, owner-supplied plans and content, DPDP requests, retention runs, and
          hash-chained audit logs.
        </p>
      </header>

      <div className="flex flex-wrap gap-2">
        {(
          [
            ["staff", "Staff & Roles"],
            ["plans", "Plans"],
            ["content", "Content Pages"],
            ["lookups", "Lookups"],
            ["privacy", "Privacy Queue"],
            ["retention", "Retention"],
          ] as Array<[AdminTab, string]>
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-xl border px-4 py-2 text-xs font-semibold ${
              tab === k
                ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            }`}
          >
            {lbl}
          </button>
        ))}
        <button
          type="button"
          onClick={() => void loadAudit()}
          className={`rounded-xl border px-4 py-2 text-xs font-semibold ${
            tab === "audit"
              ? "border-[var(--accent-gold)] bg-[var(--accent-gold-soft)]"
              : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          }`}
        >
          Audit Log
        </button>
      </div>

      {tab === "staff" ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={(e) => void createStaff(e)}
            className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] text-xs"
          >
            <h2 className="font-display text-2xl font-semibold">Create Staff Account</h2>
            <input
              type="text"
              required
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
            <input
              type="text"
              required
              placeholder="Display Name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
            <input
              type="email"
              required
              placeholder="Staff Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
            <input
              type="password"
              required
              minLength={12}
              placeholder="Password (12+ chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as RoleKey)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            >
              <option value="registration_desk">Registration Desk</option>
              <option value="matchmaker">Matchmaker</option>
              <option value="accounts">Accounts</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 font-semibold text-[var(--bg-surface)]"
            >
              Create Staff User
            </button>
            {newStaffMfa ? (
              <div className="rounded-xl border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] p-3 font-mono break-all">
                TOTP Secret: {newStaffMfa.totpSecretBase32}
              </div>
            ) : null}
          </form>

          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] text-xs">
            <h2 className="font-display text-2xl font-semibold">Staff Directory</h2>
            <ul className="mt-3 space-y-2.5">
              {data.staff.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3"
                >
                  <div>
                    <p className="font-semibold">
                      {s.displayName} (@{s.username})
                    </p>
                    <p className="text-[var(--ink-muted)]">
                      Roles: {s.roles.join(", ")} · {s.status}
                    </p>
                  </div>
                  {s.id === currentStaffId ? (
                    <span className="text-[var(--ink-muted)]">Self (role change blocked)</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === "plans" ? (
        <div className="grid gap-6 lg:grid-cols-2 text-xs">
          <form
            onSubmit={(e) => void upsertPlan(e)}
            className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
          >
            <h2 className="font-display text-2xl font-semibold">Add / Update Plan</h2>
            <input
              type="text"
              required
              placeholder="Key (e.g., standard)"
              value={planKey}
              onChange={(e) => setPlanKey(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
            <input
              type="text"
              required
              placeholder="Plan Name"
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                required
                min={1}
                placeholder="Price (INR)"
                value={planRupees}
                onChange={(e) => setPlanRupees(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
              />
              <input
                type="number"
                required
                min={1}
                placeholder="Validity Days"
                value={planDays}
                onChange={(e) => setPlanDays(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
              />
            </div>
            <textarea
              rows={2}
              value={planInclusions}
              onChange={(e) => setPlanInclusions(e.target.value)}
              placeholder="Comma-separated inclusions"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
            />
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={planPublic}
                onChange={(e) => setPlanPublic(e.target.checked)}
                className="h-4 w-4 rounded"
              />
              <span>Publish on public /plans page (FR-002)</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 font-semibold text-[var(--bg-surface)]"
            >
              Save Plan
            </button>
          </form>

          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]">
            <h2 className="font-display text-2xl font-semibold">Configured Plans</h2>
            <ul className="mt-3 space-y-2">
              {data.plans.map((pl) => (
                <li key={pl.id} className="rounded-xl border border-[var(--border-subtle)] p-3">
                  <p className="font-semibold">
                    {pl.name} ({pl.key}) — {formatInrFromPaise(pl.pricePaise)}
                  </p>
                  <p className="text-[var(--ink-muted)]">
                    {pl.validityDays}d · {pl.isPublic ? "Public" : "Internal"} ·{" "}
                    {pl.active ? "Active" : "Inactive"}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === "content" ? (
        <form
          onSubmit={(e) => void upsertAbout(e)}
          className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] text-xs"
        >
          <h2 className="font-display text-2xl font-semibold">About Page Content (/about)</h2>
          <p className="text-[var(--ink-muted)]">
            Pages remain hidden (404) until published with owner-supplied text (OI-01 / FR-002).
          </p>
          <input
            type="text"
            required
            value={aboutTitle}
            onChange={(e) => setAboutTitle(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
          />
          <textarea
            required
            rows={5}
            value={aboutBody}
            onChange={(e) => setAboutBody(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
          />
          <select
            value={aboutStatus}
            onChange={(e) => setAboutStatus(e.target.value as "draft" | "published")}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2"
          >
            <option value="draft">Draft (hidden)</option>
            <option value="published">Published (visible in header & footer)</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="ml-2 rounded-xl bg-[var(--ink-primary)] px-4 py-2 font-semibold text-[var(--bg-surface)]"
          >
            Save About Page
          </button>
        </form>
      ) : null}

      {tab === "lookups" ? (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] text-xs">
          <h2 className="font-display text-2xl font-semibold">Active Lookups ({data.lookups.length})</h2>
          <p className="text-[var(--ink-muted)]">
            Managed community, state, city, education, and mother-tongue lists (OI-19).
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {data.lookups.slice(0, 30).map((item) => (
              <div key={item.id} className="rounded-xl border border-[var(--border-subtle)] p-2.5">
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">{item.listKey}</span>
                <p className="font-semibold">{item.labelEn}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {tab === "privacy" ? (
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] text-xs">
          <h2 className="font-display text-2xl font-semibold">Member Privacy Requests</h2>
          <ul className="mt-3 space-y-2.5">
            {data.privacyRequests.map((req) => (
              <li
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3"
              >
                <div>
                  <p className="font-semibold">
                    {req.kind} · {formatIstDateTime(req.requestedAt)}
                  </p>
                  <StatusBadge label={req.status} />
                </div>
                {req.status === "requested" || req.status === "in_progress" ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePrivacy(req.id, "completed")}
                      className="rounded-lg bg-[var(--status-success)] px-3 py-1 font-semibold text-white"
                    >
                      Mark Completed
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handlePrivacy(req.id, "rejected")}
                      className="rounded-lg border border-[var(--status-danger)]/40 px-3 py-1 font-semibold text-[var(--status-danger)]"
                    >
                      Reject
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === "retention" ? (
        <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] text-xs">
          <h2 className="font-display text-2xl font-semibold">Retention Purge (Preview → Confirm)</h2>
          <p className="text-[var(--ink-secondary)]">
            Every purge job runs a mandatory Preview before Execution (P40 → P41).
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runRetentionPreview()}
              className="rounded-xl bg-[var(--ink-primary)] px-4 py-2 font-semibold text-[var(--bg-surface)]"
            >
              Preview Abandoned Drafts (90+ days)
            </button>
            {previewRun ? (
              <button
                type="button"
                onClick={() => setExecuteModalOpen(true)}
                className="rounded-xl bg-[var(--status-danger)] px-4 py-2 font-semibold text-white"
              >
                Execute Purge ({previewRun.candidateCount} candidates)
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {tab === "audit" ? (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Time
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Action
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Actor / Entity
                </th>
                <th scope="col" className="px-4 py-3 font-semibold">
                  Outcome
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5">{formatIstDateTime(log.at)}</td>
                  <td className="px-4 py-2.5 font-mono font-semibold">{log.action}</td>
                  <td className="px-4 py-2.5">
                    {log.actorType} → {log.entityType}:{log.entityId.slice(0, 8)}
                  </td>
                  <td className="px-4 py-2.5">
                    <StatusBadge label={log.outcome} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      <ConfirmModal
        open={executeModalOpen}
        title="Execute Retention Purge?"
        description={`This will permanently delete ${previewRun?.candidateCount ?? 0} expired abandoned draft(s).`}
        confirmLabel="Execute Retention Purge"
        confirmTone="danger"
        requiredTypedWord="EXECUTE"
        isBusy={busy}
        onConfirm={() => void executeRetention()}
        onCancel={() => setExecuteModalOpen(false)}
      />
    </div>
  );
}
