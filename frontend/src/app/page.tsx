import Image from "next/image";
import Link from "next/link";
import heroBannerImg from "../../public/brand/hero-banner.jpg";
import {
  CalendarHeart,
  Crown,
  HeartHandshake,
  LockKeyhole,
  MessagesSquare,
  UserRound,
} from "lucide-react";
import { BrandWordmark, PublicShell } from "@/components/SiteChrome";
import { fetchBackendSsr } from "@/lib/backendClient";
import type { FeaturedPublicProfile } from "@/lib/contracts";
import { isTemporaryDeploymentMode } from "@/lib/deployment";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

const BENEFITS = [
  {
    icon: LockKeyhole,
    title: "Privacy and Security",
    text: "Your personal details remain private. Nothing is shared without your explicit consent.",
  },
  {
    icon: HeartHandshake,
    title: "Meaningful Connections",
    text: "Matches are curated around shared values, education, family background and life goals.",
  },
  {
    icon: MessagesSquare,
    title: "Dedicated Support",
    text: "Personal guidance from our Hyderabad team from registration through family introduction.",
  },
];

const STEPS = [
  { title: "Create Your Account", text: "Register with your name, email, mobile number and password." },
  { title: "Complete Your Biodata", text: "Add personal, educational, family details and partner preferences." },
  { title: "Discover Compatible Matches", text: "Review thoughtfully selected matches aligned with your preferences." },
  { title: "Connect With Suitable Families", text: "Take conversations forward only after mutual consent." },
];

export default async function HomePage() {
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();

  let featured: FeaturedPublicProfile[] = [];
  let stories: Array<{ id: string; title: string; summaryMd: string; updatedAt: number }> = [];
  if (!isTemporaryDeploymentMode()) {
    try {
      const data = await fetchBackendSsr<{
        featuredProfiles: FeaturedPublicProfile[];
        stories: Array<{ id: string; title: string; summaryMd: string; updatedAt: number }>;
      }>("/api/internal/ssr/public/home");
      featured = data.featuredProfiles;
      stories = navVisibility.successStories ? data.stories.slice(0, 3) : [];
    } catch {
      featured = [];
      stories = [];
    }
  }
  const ctaHref = isMemberSignedIn ? "/account" : "/register";

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
      bare
    >
      {/* Opening Hero Banner */}
      <section
        aria-label="Lifepartner24.com Matrimony"
        className="flex min-h-[calc(100dvh-69px)] w-full items-center justify-center px-4 py-8 sm:px-8 sm:py-12 lg:px-12 lg:py-16"
      >
        <div className="mx-auto flex w-full max-w-6xl items-center justify-center">
          <Image
            src={heroBannerImg}
            alt="Lifepartner24.com Matrimony"
            loading="eager"
            fetchPriority="high"
            sizes="(min-width: 1280px) 1152px, (min-width: 640px) 90vw, 94vw"
            className="h-auto max-h-[calc(100dvh-140px)] w-full rounded-2xl border border-[var(--border-subtle)] object-contain shadow-[var(--shadow-card)]"
          />
        </div>
      </section>

      {/* 1. Hero Section */}
      <section className="lp-container grid items-center gap-10 py-12 sm:py-16 lg:grid-cols-2 lg:gap-16 lg:py-20">
        <div>
          <h1 className="max-w-xl">Find Your Life Partner With Confidence</h1>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href={ctaHref} className="lp-btn lp-btn-primary">
              Begin Your Journey
            </Link>
            <Link href="/how-it-works" className="lp-btn lp-btn-secondary">
              How It Works
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)]">
          <Image
            src="/images/wedding-couple.jpg"
            alt="Bride and groom standing together beneath a floral wedding mandap at sunset"
            width={1024}
            height={534}
            sizes="(min-width: 1024px) 560px, 100vw"
            className="h-auto w-full object-cover"
          />
        </div>
      </section>

      {/* 2. Featured Premium Matches */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
        <div className="lp-container py-14 sm:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <p className="lp-eyebrow">Verified Members</p>
            <h2 className="mt-3">Featured Premium Matches</h2>
            <p className="mt-3 text-sm text-[var(--ink-secondary)]">
              Profiles displayed only for verified members who have explicitly opted into public
              showcase.
            </p>
          </div>

          {featured.length === 0 ? (
            <div className="lp-card mx-auto mt-10 max-w-xl p-8 text-center">
              <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--accent-gold)] text-[var(--accent-gold-text)]">
                <UserRound className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
              </span>
              <h3 className="mt-4">Verified Member Profiles Coming Soon</h3>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                We only display real profiles that are verified by our team and approved by the
                member for public showcase.
              </p>
              <div className="mt-6">
                <Link href={ctaHref} className="lp-btn lp-btn-primary lp-btn-sm">
                  Create Your Profile
                </Link>
              </div>
            </div>
          ) : (
            <ul className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {featured.map((member) => (
                <li
                  key={member.profileId}
                  className="lp-card flex h-full flex-col items-center justify-between p-6 text-center"
                >
                  <div className="flex w-full flex-col items-center">
                    <div className="relative h-28 w-28">
                      {member.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={member.photoUrl}
                          alt={`${member.displayName} profile photograph`}
                          className="lp-avatar h-28 w-28"
                        />
                      ) : (
                        <div className="lp-avatar flex h-28 w-28 items-center justify-center bg-[var(--bg-surface-subtle)] font-display text-3xl text-[var(--accent-gold-text)]">
                          {member.displayName.slice(0, 1).toUpperCase()}
                        </div>
                      )}
                      {member.isPremium ? (
                        <span
                          title="Premium Member"
                          className="absolute -bottom-1 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--accent-gold)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase"
                        >
                          <Crown className="h-3 w-3" aria-hidden="true" />
                          Premium
                        </span>
                      ) : null}
                    </div>

                    <h3 className="mt-5 text-lg">{member.displayName}</h3>
                    <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                      {member.age} yrs · {member.profession}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">{member.location}</p>
                  </div>

                  <Link
                    href={`/profiles/${member.profileId}`}
                    className="lp-btn lp-btn-secondary lp-btn-sm mt-5 w-full"
                  >
                    View Profile
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* 3. Why Choose Lifepartner24 */}
      <section className="lp-container py-14 sm:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <p className="lp-eyebrow">Our promise</p>
          <h2 className="mt-3">
            Why Choose <BrandWordmark />
          </h2>
        </div>
        <ul className="mt-10 grid gap-8 md:grid-cols-3">
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="text-center">
              <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full border border-[var(--accent-gold)] text-[var(--accent-gold-text)]">
                <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
              </span>
              <h3 className="mt-4">{title}</h3>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* Profile and Family Background Disclaimer */}
      <div className="lp-container pb-10 sm:pb-12">
        <p
          role="note"
          className="mx-auto max-w-3xl rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-3.5 text-center text-xs leading-relaxed text-[var(--ink-secondary)] sm:text-sm"
        >
          Profile and Family Background Disclaimer: No Guarantee of Match, Compatibility or Marriage
        </p>
      </div>

      {/* 4. How It Works */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
        <div className="lp-container py-14 sm:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <h2>How It Works</h2>
          </div>
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="lp-card p-6">
                <span className="font-display text-3xl text-[var(--accent-gold)]">0{i + 1}</span>
                <h3 className="mt-3">{step.title}</h3>
                <p className="mt-2 text-sm text-[var(--ink-secondary)]">{step.text}</p>
              </li>
            ))}
          </ol>
          <p className="mt-7 text-center">
            <Link
              href="/how-it-works"
              className="text-sm font-semibold text-[var(--accent-gold-text)] underline underline-offset-4"
            >
              Learn more about our process
            </Link>
          </p>
        </div>
      </section>

      {/* 5. Event Management */}
      <section className="lp-container grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-2 lg:gap-16">
        <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] lg:order-2">
          <Image
            src="/images/event-management.jpg"
            alt="Elegant wedding stage decorated with fresh flowers and warm lights"
            width={1600}
            height={1200}
            sizes="(min-width: 1024px) 560px, 100vw"
            className="h-auto w-full"
          />
        </div>
        <div className="lg:order-1">
          <span className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--accent-gold)] text-[var(--accent-gold-text)]">
            <CalendarHeart className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </span>
          <h2 className="mt-4">Event Management</h2>
          <p className="mt-3 max-w-lg text-[var(--ink-secondary)]">
            Beyond matchmaking, we help families plan engagements, wedding receptions and
            ceremonies, with thoughtful coordination from first idea to the celebration day.
          </p>
          <div className="mt-6">
            <Link href="/event-management" className="lp-btn lp-btn-secondary">
              Enquire About Events
            </Link>
          </div>
        </div>
      </section>

      {/* 6. Success Stories (only if real approved stories exist) */}
      {stories.length > 0 ? (
        <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
          <div className="lp-container py-14 sm:py-16">
            <div className="mx-auto max-w-2xl text-center">
              <p className="lp-eyebrow">Happy beginnings</p>
              <h2 className="mt-3">Success Stories</h2>
            </div>
            <ul className="mt-10 grid gap-6 md:grid-cols-3">
              {stories.map((story) => (
                <li key={story.id} className="lp-card p-6">
                  <h3>{story.title}</h3>
                  <p className="mt-3 text-sm text-[var(--ink-secondary)]">{story.summaryMd}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {/* 7. Final Call to Action */}
      <section className="lp-container py-14 sm:py-16">
        <div className="lp-card px-6 py-12 text-center sm:px-12">
          <h2 className="mx-auto max-w-2xl">
            Your Journey Towards a Meaningful Connection Begins Here
          </h2>
          <div className="mt-8">
            <Link href={ctaHref} className="lp-btn lp-btn-primary">
              Create Your Profile
            </Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
