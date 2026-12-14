"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Eye, EyeOff, KeyRound, Trash2, UserRound } from "lucide-react";
import { apiRequest } from "@/lib/format";
import { useAppShell } from "./AppProviders";
import { BusyButtonContent } from "./UiPrimitives";

export function MemberSettingsClient({
  csrfToken,
  initialSummary,
}: {
  csrfToken: string;
  initialSummary: {
    fullName: string;
    email: string | null;
    phoneMasked: string;
    preferredLanguage: string;
    hasPassword?: boolean;
  };
}) {
  const [hasPassword, setHasPassword] = useState(initialSummary.hasPassword ?? true);
  const { pushToast } = useAppShell();
  const [fullName, setFullName] = useState(initialSummary.fullName);
  const [preferredLanguage, setPreferredLanguage] = useState<"en" | "te" | "hi">(
    (initialSummary.preferredLanguage as "en" | "te" | "hi") || "en",
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const saveAccount = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await apiRequest("/api/account/settings", {
        method: "PATCH",
        csrfToken,
        body: { fullName: fullName.trim(), preferredLanguage },
      });
      pushToast("Account settings updated.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not save settings.", "error");
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (newPassword !== confirmPassword) {
      setPasswordError("New passwords do not match.");
      return;
    }
    setSavingPassword(true);
    try {
      await apiRequest("/api/account/password", {
        method: "POST",
        csrfToken,
        body: {
          ...(hasPassword ? { currentPassword } : {}),
          newPassword,
          confirmPassword,
        },
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      if (!hasPassword) {
        setHasPassword(true);
        pushToast("Password set! You can now also sign in with your mobile or email.", "success");
      } else {
        pushToast("Password updated. Other device sessions were signed out.", "success");
      }
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Could not change password.");
    } finally {
      setSavingPassword(false);
    }
  };

  const deleteAccount = async (e: FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    if (deleteConfirm.trim().toUpperCase() !== "DELETE") {
      setDeleteError("Please type DELETE to confirm permanent account deletion.");
      return;
    }
    setDeletingAccount(true);
    try {
      await apiRequest("/api/account/settings", {
        method: "DELETE",
        csrfToken,
        body: {
          currentPassword: deletePassword,
          confirmationText: deleteConfirm.trim(),
        },
      });
      pushToast("Your account and all associated data have been permanently deleted.", "success");
      window.location.assign("/");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete account.");
      setDeletingAccount(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 sm:space-y-6">
      <header className="lp-card p-4 sm:p-8">
        <p className="lp-eyebrow">Member Account</p>
        <h1 className="mt-0.5 !text-2xl sm:mt-1 sm:!text-3xl">Account Settings &amp; Security</h1>
      </header>

      <form onSubmit={(e) => void saveAccount(e)} className="lp-card space-y-4 p-4 sm:p-8">
        <div className="flex items-center gap-2">
          <UserRound className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
          <h2 className="!text-lg sm:!text-xl">Account Information</h2>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="lp-label">
            Full Name *
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="lp-input"
            />
          </label>

          <label className="lp-label">
            Preferred Language
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as "en" | "te" | "hi")}
              className="lp-input"
            >
              <option value="en">English</option>
              <option value="te">Telugu</option>
              <option value="hi">Hindi</option>
            </select>
          </label>
        </div>

        <div className="grid gap-4 text-sm text-[var(--ink-secondary)] sm:grid-cols-2">
          <div>
            <span className="text-xs text-[var(--ink-muted)]">Registered Email</span>
            <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
              {initialSummary.email ?? "Not set"}
            </p>
          </div>
          <div>
            <span className="text-xs text-[var(--ink-muted)]">Registered Mobile</span>
            <p className="mt-0.5 font-medium text-[var(--ink-primary)]">
              {initialSummary.phoneMasked}
            </p>
          </div>
        </div>

        <div className="pt-2">
          <button type="submit" disabled={savingProfile} className="lp-btn lp-btn-secondary lp-btn-sm">
            <BusyButtonContent busy={savingProfile} idleLabel="Save Account Settings" />
          </button>
        </div>
      </form>

      <form onSubmit={(e) => void changePassword(e)} className="lp-card space-y-4 p-4 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
            <h2 className="!text-lg sm:!text-xl">{hasPassword ? "Change Password" : "Set Account Password"}</h2>
          </div>
          <Link
            href="/account/sessions"
            className="text-xs font-medium text-[var(--accent-gold-text)] underline underline-offset-4"
          >
            Manage active sessions
          </Link>
        </div>

        {!hasPassword ? (
          <p className="text-xs text-[var(--ink-secondary)]">
            Your account uses Google Sign-In. Set a password below if you also want to sign in with
            your registered mobile number or email address.
          </p>
        ) : null}

        {passwordError ? (
          <div role="alert" className="lp-alert-error">
            {passwordError}
          </div>
        ) : null}

        {hasPassword ? (
          <label className="lp-label">
            Current Password *
            <div className="relative mt-1.5">
              <input
                type={showPass ? "text" : "password"}
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="lp-input !mt-0 pr-11"
              />
              <button
                type="button"
                onClick={() => setShowPass(!showPass)}
                aria-label={showPass ? "Hide passwords" : "Show passwords"}
                className="absolute top-2 right-2 rounded-lg p-2 text-[var(--ink-muted)]"
              >
                {showPass ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </label>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="lp-label">
            New Password *
            <div className="relative mt-1.5">
              <input
                type={showPass ? "text" : "password"}
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="lp-input !mt-0 pr-11"
              />
              {!hasPassword ? (
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  aria-label={showPass ? "Hide passwords" : "Show passwords"}
                  className="absolute top-2 right-2 rounded-lg p-2 text-[var(--ink-muted)]"
                >
                  {showPass ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              ) : null}
            </div>
          </label>
          <label className="lp-label">
            Confirm New Password *
            <input
              type={showPass ? "text" : "password"}
              required
              minLength={8}
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="lp-input"
            />
          </label>
        </div>

        <p className="text-xs text-[var(--ink-muted)]">
          Minimum 8 characters, including at least one letter and one number.
        </p>

        <div className="pt-1">
          <button type="submit" disabled={savingPassword} className="lp-btn lp-btn-primary lp-btn-sm">
            <BusyButtonContent
              busy={savingPassword}
              idleLabel={hasPassword ? "Update Password" : "Set Password"}
            />
          </button>
        </div>
      </form>

      <form
        onSubmit={(e) => void deleteAccount(e)}
        className="lp-card space-y-4 border-rose-200 bg-rose-50/40 p-4 sm:p-8"
      >
        <div className="flex items-center gap-2 text-rose-800">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <h2 className="!text-lg text-rose-900 sm:!text-xl">Delete Account Permanently</h2>
        </div>
        <p className="text-sm text-[var(--ink-secondary)]">
          This permanently deletes your account, all matrimonial profiles, biodata, partner
          preferences, uploaded photos and documents, drafts, suggestions, notifications, and active
          sessions. This action cannot be undone.
        </p>

        {deleteError ? (
          <div role="alert" className="lp-alert-error">
            {deleteError}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          {hasPassword ? (
            <label className="lp-label">
              Current Password *
              <input
                type="password"
                required
                autoComplete="current-password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                className="lp-input"
              />
            </label>
          ) : null}
          <label className="lp-label">
            Type DELETE to Confirm *
            <input
              type="text"
              required
              placeholder="DELETE"
              value={deleteConfirm}
              onChange={(e) => setDeleteConfirm(e.target.value)}
              className="lp-input"
            />
          </label>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={deletingAccount || deleteConfirm.trim().toUpperCase() !== "DELETE"}
            className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <BusyButtonContent busy={deletingAccount} idleLabel="Delete My Account & All Data" />
          </button>
        </div>
      </form>
    </div>
  );
}
