import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Briefcase, Crown, GraduationCap, Heart, MapPin, Users } from "lucide-react";
import { PublicShell } from "@/components/SiteChrome";
import { fetchBackendSsr, NotFoundError } from "@/lib/backendClient";
import type { PublicProfileDetail } from "@/lib/contracts";
import { isTemporaryDeploymentMode } from "@/lib/deployment";
import { formatHeightCm } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();

  if (isTemporaryDeploymentMode()) {
    notFound();
  }

  let profile: PublicProfileDetail;
  try {
    const res = await fetchBackendSsr<{ profile: PublicProfileDetail }>(
      `/api/internal/ssr/public/profiles/${encodeURIComponent(id)}`,
    );
    profile = res.profile;
  } catch (err) {
    if (err instanceof NotFoundError) notFound();
    throw err;
  }

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <div className="mx-auto max-w-4xl space-y-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Home</span>
        </Link>

        {/* Header Summary */}
        <section className="lp-card flex flex-col items-center gap-6 p-7 text-center sm:flex-row sm:p-10 sm:text-left">
          {profile.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profile.photoUrl}
              alt={`${profile.displayName} profile photograph`}
              className="lp-avatar h-36 w-36 shrink-0"
            />
          ) : (
            <div className="lp-avatar flex h-36 w-36 shrink-0 items-center justify-center bg-[var(--bg-surface-subtle)] font-display text-4xl text-[var(--accent-gold-text)]">
              {profile.displayName.slice(0, 1).toUpperCase()}
            </div>
          )}

          <div className="flex-1">
            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:justify-start">
              <h1 className="!text-3xl sm:!text-4xl">{profile.displayName}</h1>
              {profile.isPremium ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-gold-text)]">
                  <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                  Premium Member
                </span>
              ) : null}
            </div>
            <p className="mt-2 text-base text-[var(--ink-secondary)]">
              {profile.age} years · {profile.maritalStatus.replace("_", " ")} ·{" "}
              {formatHeightCm(profile.heightCm)}
            </p>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)]">
              <MapPin className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
              <span>{profile.location}</span>
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3 sm:justify-start">
              <Link
                href={isMemberSignedIn ? "/account" : `/login?next=/profiles/${profile.profileId}`}
                className="lp-btn lp-btn-primary lp-btn-sm"
              >
                {isMemberSignedIn ? "Connect Through My Account" : "Sign In to Connect"}
              </Link>
              <Link href="/contact" className="lp-btn lp-btn-secondary lp-btn-sm">
                Enquire With Our Team
              </Link>
            </div>
          </div>
        </section>

        {/* Organized Details */}
        <div className="grid gap-6 md:grid-cols-2">
          <section className="lp-card p-6">
            <h2 className="!text-xl">Personal Information</h2>
            <dl className="mt-4 space-y-2.5 text-sm">
              <div className="flex justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
                <dt className="text-[var(--ink-muted)]">Age</dt>
                <dd className="font-medium">{profile.age} years (self-declared)</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
                <dt className="text-[var(--ink-muted)]">Height</dt>
                <dd className="font-medium">{formatHeightCm(profile.heightCm)}</dd>
              </div>
              {profile.motherTongueLabel ? (
                <div className="flex justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
                  <dt className="text-[var(--ink-muted)]">Mother Tongue</dt>
                  <dd className="font-medium">{profile.motherTongueLabel}</dd>
                </div>
              ) : null}
              {profile.diet ? (
                <div className="flex justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
                  <dt className="text-[var(--ink-muted)]">Diet</dt>
                  <dd className="font-medium capitalize">{profile.diet.replace("_", " ")}</dd>
                </div>
              ) : null}
              {profile.religionLabel ? (
                <div className="flex justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
                  <dt className="text-[var(--ink-muted)]">Religion</dt>
                  <dd className="font-medium">{profile.religionLabel}</dd>
                </div>
              ) : null}
              {profile.communityLabel ? (
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--ink-muted)]">Community</dt>
                  <dd className="font-medium">{profile.communityLabel}</dd>
                </div>
              ) : null}
            </dl>
          </section>

          <section className="lp-card space-y-5 p-6">
            <div>
              <div className="flex items-center gap-2">
                <GraduationCap
                  className="h-4 w-4 text-[var(--accent-gold-text)]"
                  aria-hidden="true"
                />
                <h2 className="!text-xl">Education</h2>
              </div>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                {profile.educationSummary || profile.qualificationLabel || "Shared upon mutual consent"}
              </p>
              {profile.institution ? (
                <p className="mt-1 text-xs text-[var(--ink-muted)]">{profile.institution}</p>
              ) : null}
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center gap-2">
                <Briefcase
                  className="h-4 w-4 text-[var(--accent-gold-text)]"
                  aria-hidden="true"
                />
                <h2 className="!text-xl">Profession &amp; Location</h2>
              </div>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                {profile.designation || profile.profession || "Shared upon mutual consent"}
                {profile.employer ? ` · ${profile.employer}` : ""}
              </p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">
                Location: {profile.workLocation ?? profile.location}
              </p>
            </div>
          </section>

          {profile.familyDetails ? (
            <section className="lp-card p-6">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
                <h2 className="!text-xl">Family Details</h2>
              </div>
              <dl className="mt-4 space-y-2 text-sm text-[var(--ink-secondary)]">
                {profile.familyDetails.fatherOccupation ? (
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Father&apos;s Occupation</dt>
                    <dd className="font-medium text-[var(--ink-primary)]">
                      {profile.familyDetails.fatherOccupation}
                    </dd>
                  </div>
                ) : null}
                {profile.familyDetails.motherOccupation ? (
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Mother&apos;s Occupation</dt>
                    <dd className="font-medium text-[var(--ink-primary)]">
                      {profile.familyDetails.motherOccupation}
                    </dd>
                  </div>
                ) : null}
                {profile.familyDetails.nativePlace ? (
                  <div>
                    <dt className="text-xs text-[var(--ink-muted)]">Native Place</dt>
                    <dd className="font-medium text-[var(--ink-primary)]">
                      {profile.familyDetails.nativePlace}
                    </dd>
                  </div>
                ) : null}
              </dl>
            </section>
          ) : null}

          {profile.preferences ? (
            <section className="lp-card p-6">
              <div className="flex items-center gap-2">
                <Heart className="h-4 w-4 text-[var(--accent-gold-text)]" aria-hidden="true" />
                <h2 className="!text-xl">Partner Preferences</h2>
              </div>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between gap-4 border-b border-[var(--border-subtle)] pb-2">
                  <dt className="text-[var(--ink-muted)]">Preferred Age</dt>
                  <dd className="font-medium">
                    {profile.preferences.ageMin} – {profile.preferences.ageMax} years
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--ink-muted)]">Marital Status</dt>
                  <dd className="font-medium capitalize">
                    {profile.preferences.maritalStatuses.map((s) => s.replace("_", " ")).join(", ")}
                  </dd>
                </div>
              </dl>
              {profile.preferences.otherExpectations ? (
                <p className="mt-3 text-sm text-[var(--ink-secondary)]">
                  {profile.preferences.otherExpectations}
                </p>
              ) : null}
            </section>
          ) : null}
        </div>
      </div>
    </PublicShell>
  );
}
