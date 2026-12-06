"use client";

import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import type { AdminOverview } from "@/lib/contracts";
import { apiRequest, formatInrFromPaise } from "@/lib/format";
import { useAppShell } from "./AppProviders";

type SettingsTab = "plans" | "content" | "stories" | "faqs" | "lookups" | "security";

export function AdminSettingsClient({
  csrfToken,
  initialData,
}: {
  csrfToken: string;
  initialData: AdminOverview;
}) {
  const { pushToast } = useAppShell();
  const [tab, setTab] = useState<SettingsTab>("plans");
  const [data, setData] = useState(initialData);
  const [busy, setBusy] = useState(false);

  // Plan editor
  const [planKey, setPlanKey] = useState("");
  const [planName, setPlanName] = useState("");
  const [planRupees, setPlanRupees] = useState("5000");
  const [planDays, setPlanDays] = useState("180");
  const [planInclusions, setPlanInclusions] = useState(
    "Verification call,Curated suggestions,Private introductions",
  );
  const [planPublic, setPlanPublic] = useState(true);

  // About content editor
  const [aboutTitle, setAboutTitle] = useState(
    initialData.contentPages.find((p) => p.slug === "about")?.title ?? "About Lifepartner24",
  );
  const [aboutBody, setAboutBody] = useState(
    initialData.contentPages.find((p) => p.slug === "about")?.bodyMd ?? "",
  );
  const [aboutStatus, setAboutStatus] = useState<"draft" | "published">(
    (initialData.contentPages.find((p) => p.slug === "about")?.status as "draft" | "published") ??
      "draft",
  );

  // Success story editor
  const [storyTitle, setStoryTitle] = useState("");
  const [storySummary, setStorySummary] = useState("");
  const [storyConsentRef, setStoryConsentRef] = useState("");
  const [storyPublished, setStoryPublished] = useState(false);

  // FAQ editor
  const [faqCategory, setFaqCategory] = useState("general");
  const [faqQuestion, setFaqQuestion] = useState("");
  const [faqAnswer, setFaqAnswer] = useState("");
  const [faqPublished, setFaqPublished] = useState(true);

  // Admin password change
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [pwStatus, setPwStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const reloadAdmin = async () => {
    const fresh = await apiRequest<AdminOverview>("/api/admin/overview");
    setData(fresh);
  };

  const upsertPlan = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest("/api/admin/overview", {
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
      pushToast("Membership plan saved.", "success");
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
      await apiRequest("/api/admin/overview", {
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

  const upsertStory = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest("/api/admin/overview", {
        method: "POST",
        csrfToken,
        body: {
          action: "upsert_story",
          title: storyTitle,
          summaryMd: storySummary,
          consentEvidenceRef: storyConsentRef,
          published: storyPublished,
        },
      });
      setStoryTitle("");
      setStorySummary("");
      setStoryConsentRef("");
      await reloadAdmin();
      pushToast("Success story saved.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save story.", "error");
    } finally {
      setBusy(false);
    }
  };

  const upsertFaq = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest("/api/admin/overview", {
        method: "POST",
        csrfToken,
        body: {
          action: "upsert_faq",
          category: faqCategory,
          question: faqQuestion,
          answerMd: faqAnswer,
          published: faqPublished,
        },
      });
      setFaqQuestion("");
      setFaqAnswer("");
      await reloadAdmin();
      pushToast("FAQ item saved.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save FAQ.", "error");
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwStatus(null);
    if (newPassword !== confirmPassword) {
      setPwStatus({ kind: "err", text: "New passwords do not match." });
      return;
    }
    if (newPassword.length < 12) {
      setPwStatus({ kind: "err", text: "New password must be at least 12 characters long." });
      return;
    }

    setBusy(true);
    try {
      const res = await apiRequest<{ message?: string }>("/api/admin/auth/change-password", {
        method: "POST",
        csrfToken,
        body: { currentPassword, newPassword, confirmPassword },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwStatus({
        kind: "ok",
        text: res.message ?? "Administrator password updated successfully.",
      });
      pushToast("Administrator password updated.", "success");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not change password.";
      setPwStatus({ kind: "err", text: msg });
      pushToast(msg, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="lp-card p-6 sm:p-8">
        <p className="lp-eyebrow">Site &amp; Content Configuration</p>
        <h1 className="mt-1 font-display text-3xl font-semibold text-[#303039]">
          Platform Settings &amp; Content
        </h1>
        <p className="mt-1 text-sm text-[#69686A]">
          Manage public membership plans, About page, verified couple testimonials, FAQs, and
          lookup directories.
        </p>

        <div className="mt-5 flex flex-wrap gap-2">
          {(
            [
              ["plans", "Plans"],
              ["content", "About Page"],
              ["stories", "Success Stories"],
              ["faqs", "FAQs"],
              ["lookups", `Lookups (${data.lookups.length})`],
              ["security", "Security & Password"],
            ] as Array<[SettingsTab, string]>
          ).map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`rounded-full border px-4 py-2 text-xs font-medium ${
                tab === k
                  ? "border-[#C6B16D] bg-[#F1EFE4] text-[#303039]"
                  : "border-[#E6E1D3] bg-[#FFFFFF] text-[#69686A]"
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </header>

      {tab === "plans" ? (
        <div className="grid gap-6 text-xs lg:grid-cols-2">
          <form onSubmit={(e) => void upsertPlan(e)} className="lp-card space-y-3 p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Add / Update Plan
            </h2>
            <input
              type="text"
              required
              placeholder="Key (e.g., signature)"
              value={planKey}
              onChange={(e) => setPlanKey(e.target.value)}
              className="lp-input"
            />
            <input
              type="text"
              required
              placeholder="Plan Name"
              value={planName}
              onChange={(e) => setPlanName(e.target.value)}
              className="lp-input"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                required
                min={1}
                placeholder="Price (INR)"
                value={planRupees}
                onChange={(e) => setPlanRupees(e.target.value)}
                className="lp-input"
              />
              <input
                type="number"
                required
                min={1}
                placeholder="Validity Days"
                value={planDays}
                onChange={(e) => setPlanDays(e.target.value)}
                className="lp-input"
              />
            </div>
            <textarea
              rows={2}
              value={planInclusions}
              onChange={(e) => setPlanInclusions(e.target.value)}
              placeholder="Comma-separated inclusions"
              className="lp-input"
            />
            <label className="flex items-center gap-2 text-[#303039]">
              <input
                type="checkbox"
                checked={planPublic}
                onChange={(e) => setPlanPublic(e.target.checked)}
                className="h-4 w-4 accent-[#ED3982]"
              />
              <span>Publish on public /plans page</span>
            </label>
            <button type="submit" disabled={busy} className="lp-btn-primary px-5 py-2 text-xs">
              Save Plan
            </button>
          </form>

          <section className="lp-card p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Configured Plans
            </h2>
            <ul className="mt-3 space-y-2.5">
              {data.plans.map((pl) => (
                <li key={pl.id} className="rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-3.5">
                  <p className="font-semibold text-[#303039]">
                    {pl.name} ({pl.key}) — {formatInrFromPaise(pl.pricePaise)}
                  </p>
                  <p className="text-[#69686A]">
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
        <form onSubmit={(e) => void upsertAbout(e)} className="lp-card space-y-3 p-6 text-xs">
          <h2 className="font-display text-2xl font-semibold text-[#303039]">
            About Page Content (/about)
          </h2>
          <input
            type="text"
            required
            value={aboutTitle}
            onChange={(e) => setAboutTitle(e.target.value)}
            className="lp-input"
          />
          <textarea
            required
            rows={5}
            value={aboutBody}
            onChange={(e) => setAboutBody(e.target.value)}
            className="lp-input"
          />
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={aboutStatus}
              onChange={(e) => setAboutStatus(e.target.value as "draft" | "published")}
              className="lp-input max-w-xs"
            >
              <option value="draft">Draft (hidden)</option>
              <option value="published">Published (public)</option>
            </select>
            <button type="submit" disabled={busy} className="lp-btn-primary px-5 py-2 text-xs">
              Save About Page
            </button>
          </div>
        </form>
      ) : null}

      {tab === "stories" ? (
        <div className="grid gap-6 text-xs lg:grid-cols-2">
          <form onSubmit={(e) => void upsertStory(e)} className="lp-card space-y-3 p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Add Verified Success Story
            </h2>
            <p className="text-[#69686A]">
              Only publish stories with explicit written consent from both families.
            </p>
            <input
              type="text"
              required
              minLength={3}
              placeholder="Couple Heading (e.g., Arjun &amp; Meera — Hyderabad)"
              value={storyTitle}
              onChange={(e) => setStoryTitle(e.target.value)}
              className="lp-input"
            />
            <textarea
              required
              minLength={10}
              rows={4}
              placeholder="Verified couple testimonial..."
              value={storySummary}
              onChange={(e) => setStorySummary(e.target.value)}
              className="lp-input"
            />
            <input
              type="text"
              required
              minLength={3}
              placeholder="Consent Evidence Reference (required)"
              value={storyConsentRef}
              onChange={(e) => setStoryConsentRef(e.target.value)}
              className="lp-input"
            />
            <label className="flex items-center gap-2 text-[#303039]">
              <input
                type="checkbox"
                checked={storyPublished}
                onChange={(e) => setStoryPublished(e.target.checked)}
                className="h-4 w-4 accent-[#ED3982]"
              />
              <span>Publish on homepage &amp; /success-stories</span>
            </label>
            <button type="submit" disabled={busy} className="lp-btn-primary px-5 py-2 text-xs">
              Save Success Story
            </button>
          </form>

          <section className="lp-card p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Stored Stories ({data.stories.length})
            </h2>
            <ul className="mt-3 space-y-2.5">
              {data.stories.map((st) => (
                <li key={st.id} className="rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-3.5">
                  <p className="font-semibold text-[#303039]">{st.title}</p>
                  <p className="mt-1 text-[#69686A]">
                    {st.published ? "Published" : "Draft"} · Consent Ref: {st.consentEvidenceRef}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === "faqs" ? (
        <div className="grid gap-6 text-xs lg:grid-cols-2">
          <form onSubmit={(e) => void upsertFaq(e)} className="lp-card space-y-3 p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">Add FAQ Item</h2>
            <input
              type="text"
              required
              placeholder="Category (e.g., general, privacy, verification)"
              value={faqCategory}
              onChange={(e) => setFaqCategory(e.target.value)}
              className="lp-input"
            />
            <input
              type="text"
              required
              minLength={5}
              placeholder="Question"
              value={faqQuestion}
              onChange={(e) => setFaqQuestion(e.target.value)}
              className="lp-input"
            />
            <textarea
              required
              minLength={5}
              rows={4}
              placeholder="Answer"
              value={faqAnswer}
              onChange={(e) => setFaqAnswer(e.target.value)}
              className="lp-input"
            />
            <label className="flex items-center gap-2 text-[#303039]">
              <input
                type="checkbox"
                checked={faqPublished}
                onChange={(e) => setFaqPublished(e.target.checked)}
                className="h-4 w-4 accent-[#ED3982]"
              />
              <span>Publish on /faq</span>
            </label>
            <button type="submit" disabled={busy} className="lp-btn-primary px-5 py-2 text-xs">
              Save FAQ
            </button>
          </form>

          <section className="lp-card p-6">
            <h2 className="font-display text-2xl font-semibold text-[#303039]">
              Configured FAQs ({data.faqs.length})
            </h2>
            <ul className="mt-3 space-y-2.5">
              {data.faqs.map((f) => (
                <li key={f.id} className="rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-3.5">
                  <p className="font-semibold text-[#303039]">{f.question}</p>
                  <p className="mt-1 text-[#69686A]">
                    {f.category} · {f.published ? "Published" : "Hidden"}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}

      {tab === "lookups" ? (
        <section className="lp-card p-6 text-xs">
          <h2 className="font-display text-2xl font-semibold text-[#303039]">
            Active Lookups ({data.lookups.length})
          </h2>
          <p className="mt-1 text-[#69686A]">
            Managed community, state, city, education, and mother-tongue lists.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {data.lookups.slice(0, 45).map((item) => (
              <div key={item.id} className="rounded-xl border border-[#E6E1D3] bg-[#FFFFFF] p-3">
                <span className="font-mono text-[10px] text-[#8E7735]">{item.listKey}</span>
                <p className="font-semibold text-[#303039]">{item.labelEn}</p>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {tab === "security" ? (
        <section className="lp-card max-w-xl p-6 text-xs">
          <div className="flex items-center gap-2 text-[#8E7735]">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span className="text-[11px] font-semibold tracking-wider uppercase">
              Administrator Security
            </span>
          </div>
          <h2 className="mt-1 font-display text-2xl font-semibold text-[#303039]">
            Change Admin Password
          </h2>
          <p className="mt-1 text-[#69686A]">
            Rotate the administrator password (minimum 12 characters, non-breached). Updating the
            password revokes any other active admin sessions.
          </p>

          {pwStatus ? (
            <div
              role="alert"
              className={`mt-4 rounded-xl border px-4 py-3 text-xs font-medium ${
                pwStatus.kind === "ok"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-rose-200 bg-rose-50 text-rose-900"
              }`}
            >
              {pwStatus.text}
            </div>
          ) : null}

          <form onSubmit={(e) => void changePassword(e)} className="mt-5 space-y-4">
            <label className="block space-y-1.5 font-medium text-[#303039]">
              <span>Current Password</span>
              <div className="relative">
                <input
                  type={showCurrentPw ? "text" : "password"}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="lp-input !mt-0 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw(!showCurrentPw)}
                  aria-label={showCurrentPw ? "Hide current password" : "Show current password"}
                  className="absolute top-2 right-2 rounded-lg p-1.5 text-[#69686A] hover:bg-[#F1EFE4]"
                >
                  {showCurrentPw ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            <label className="block space-y-1.5 font-medium text-[#303039]">
              <span>New Password (min 12 characters)</span>
              <div className="relative">
                <input
                  type={showNewPw ? "text" : "password"}
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="lp-input !mt-0 pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw(!showNewPw)}
                  aria-label={showNewPw ? "Hide new password" : "Show new password"}
                  className="absolute top-2 right-2 rounded-lg p-1.5 text-[#69686A] hover:bg-[#F1EFE4]"
                >
                  {showNewPw ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            <label className="block space-y-1.5 font-medium text-[#303039]">
              <span>Confirm New Password</span>
              <input
                type={showNewPw ? "text" : "password"}
                required
                minLength={12}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="lp-input !mt-0"
              />
            </label>

            <button type="submit" disabled={busy} className="lp-btn-primary px-5 py-2.5 text-xs">
              Update Admin Password
            </button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
