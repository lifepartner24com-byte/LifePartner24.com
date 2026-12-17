import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  CalendarHeart,
  CheckCircle2,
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
    title: "Privacy and Consent First",
    text: "Your phone number, address, horoscope, and family details remain hidden unless you explicitly consent to share them.",
  },
  {
    icon: HeartHandshake,
    title: "Curated Family Compatibility",
    text: "Matches are thoughtfully reviewed around shared values, education, family background, and long-term life goals.",
  },
  {
    icon: MessagesSquare,
    title: "Dedicated Hyderabad Desk",
    text: "Personal guidance from our Vidya Nagar advisors — from Stage 1 verification calls to arranged family introductions.",
  },
];

const STEPS = [
  {
    title: "Create Your Account",
    text: "Register privately in minutes with your name, email, and mobile number.",
  },
  {
    title: "Verification Call & Onboarding",
    text: "Our desk calls to verify family consent and walk you through the next steps personally.",
  },
  {
    title: "Complete Your Biodata",
    text: "Add education, profession, family details, photos, and partner preferences.",
  },
  {
    title: "Mutual-Consent Introductions",
    text: "Review curated matches and connect with families only after both sides agree.",
  },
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
      transparentHero
    >
      {/* 1. Full-Bleed Editorial Hero With Marriage Background */}
      <section className="relative isolate overflow-hidden border-b border-[var(--border-subtle)] bg-[#232229]">
        <Image
          src="/images/hero-wedding-editorial.jpg"
          alt="Indian bride and groom in ivory and gold attire beneath a floral wedding mandap at golden-hour sunset"
          fill
          priority
          unoptimized
          sizes="100vw"
          className="object-cover object-[84%_20%] sm:object-[76%_center] lg:object-center"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#19181f]/90 via-[#19181f]/45 to-[#19181f]/20 lg:bg-gradient-to-r lg:from-[#19181f]/82 lg:via-[#19181f]/50 lg:to-[#19181f]/15"
        />

        <div className="lp-container relative z-10 flex min-h-[100dvh] items-end pt-28 pb-12 lg:items-center lg:pt-24 lg:pb-16">
          <div className="max-w-xl">
            <h1 className="!text-[clamp(2.5rem,5.5vw,4.25rem)] leading-[1.02] font-semibold tracking-tight !text-white drop-shadow-sm">
              <BrandWordmark />
            </h1>

            <div className="mt-2.5 flex items-center gap-3">
              <span className="h-px w-8 bg-[#ded1a3]/80" aria-hidden="true" />
              <span className="font-sans text-xs font-semibold tracking-[0.28em] text-[#ded1a3] uppercase sm:text-sm">
                Matrimony
              </span>
            </div>

            <p className="mt-6 max-w-lg font-display text-2xl leading-[1.2] text-[#f3edd6] sm:text-3xl">
              Find Your Life Partner With Confidence &amp; Dignity
            </p>

            <p className="mt-3.5 max-w-md text-sm leading-relaxed text-white/85 sm:text-base">
              Dedicated to{" "}
              <span className="font-semibold text-white">Hindu &amp; Christian Families</span> —
              private, verification-first matchmaking guided personally by our advisors from
              registration to mutual-consent family introductions.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link href={ctaHref} className="lp-btn lp-btn-primary">
                <span>{isMemberSignedIn ? "Go to My Dashboard" : "Begin Your Journey"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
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
            <div className="lp-card mx-auto mt-10 max-w-2xl overflow-hidden sm:grid sm:grid-cols-12">
              <div className="sm:col-span-5">
                <Image
                  src="/images/couple-portrait.jpg"
                  alt="Verified couple portrait representing Lifepartner24 member showcase"
                  width={600}
                  height={600}
                  sizes="(min-width: 640px) 240px, 100vw"
                  className="h-52 w-full object-cover sm:h-full"
                />
              </div>
              <div className="flex flex-col justify-center p-7 text-left sm:col-span-7">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--accent-gold)] text-[var(--accent-gold-text)]">
                  <UserRound className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                </span>
                <h3 className="mt-3">Verified Member Profiles Coming Soon</h3>
                <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                  We only display real profiles that are verified by our team and approved by the
                  member for public showcase.
                </p>
                <div className="mt-5">
                  <Link href={ctaHref} className="lp-btn lp-btn-primary lp-btn-sm">
                    Create Your Profile
                  </Link>
                </div>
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

      {/* 4. Personal Consultation & Why Choose Lifepartner24 */}
      <section className="lp-container py-14 sm:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-14">
          <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] lg:col-span-5">
            <Image
              src="/images/family-consultation.jpg"
              alt="Indian family speaking comfortably with a Lifepartner24 relationship advisor"
              width={900}
              height={1000}
              sizes="(min-width: 1024px) 440px, 100vw"
              className="h-full min-h-[320px] w-full object-cover"
            />
          </div>

          <div className="lg:col-span-7">
            <p className="lp-eyebrow">Our Promise</p>
            <h2 className="mt-2">
              Why Families Trust <BrandWordmark />
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
              Instead of leaving families to browse unverified public listings alone, our desk
              works alongside you with personal verification, strict privacy controls, and respectful
              introductions.
            </p>

            <ul className="mt-7 space-y-5">
              {BENEFITS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex items-start gap-4">
                  <span className="mt-0.5 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--accent-gold)] bg-[var(--bg-surface)] text-[var(--accent-gold-text)]">
                    <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
                  </span>
                  <div>
                    <h3 className="!text-lg">{title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {text}
                    </p>
                  </div>
                </li>
              ))}
            </ul>

            <p
              role="note"
              className="mt-7 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs leading-relaxed text-[var(--ink-secondary)]"
            >
              Profile and Family Background Disclaimer: No Guarantee of Match, Compatibility or
              Marriage.
            </p>
          </div>
        </div>
      </section>

      {/* 5. How It Works */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
        <div className="lp-container py-14 sm:py-16">
          <div className="mx-auto max-w-2xl text-center">
            <p className="lp-eyebrow">Step-by-Step Journey</p>
            <h2 className="mt-2">How It Works</h2>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              A clear, human-guided path from initial registration to face-to-face family meeting.
            </p>
          </div>
          <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="lp-card flex flex-col justify-between p-6">
                <div>
                  <span className="font-display text-3xl text-[var(--accent-gold)]">
                    0{i + 1}
                  </span>
                  <h3 className="mt-3">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {step.text}
                  </p>
                </div>
                <div className="mt-5 flex items-center gap-1.5 text-xs font-medium text-[var(--accent-gold-text)]">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Private &amp; Verified</span>
                </div>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex justify-center gap-4">
            <Link href="/how-it-works" className="lp-btn lp-btn-secondary lp-btn-sm">
              Learn More About Our Process
            </Link>
            <Link href={ctaHref} className="lp-btn lp-btn-primary lp-btn-sm">
              Start Registration
            </Link>
          </div>
        </div>
      </section>

      {/* 6. Event Management */}
      <section className="lp-container grid items-center gap-10 py-14 sm:py-20 lg:grid-cols-12 lg:gap-14">
        <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] lg:order-2 lg:col-span-6">
          <Image
            src="/images/event-management.jpg"
            alt="Elegant wedding stage decorated with fresh flowers and warm lights"
            width={1600}
            height={1200}
            sizes="(min-width: 1024px) 560px, 100vw"
            className="h-auto w-full object-cover"
          />
        </div>
        <div className="lg:order-1 lg:col-span-6">
          <div className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider text-[var(--accent-gold-text)] uppercase">
            <CalendarHeart className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />
            <span>Celebration Planning</span>
          </div>
          <h2 className="mt-3">Wedding &amp; Engagement Event Management</h2>
          <p className="mt-3 max-w-lg leading-relaxed text-[var(--ink-secondary)]">
            Beyond matchmaking, we help families plan engagements, wedding receptions, and
            traditional ceremonies — with thoughtful venue, decor, and hospitality coordination from
            first idea to the celebration day.
          </p>
          <ul className="mt-5 grid gap-2.5 text-sm text-[var(--ink-primary)] sm:grid-cols-2">
            <li className="flex items-center gap-2">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                aria-hidden="true"
              />
              <span>Engagement &amp; Reception Decor</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                aria-hidden="true"
              />
              <span>Traditional Mandap &amp; Lighting</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                aria-hidden="true"
              />
              <span>Family Hospitality &amp; Coordination</span>
            </li>
            <li className="flex items-center gap-2">
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--accent-gold-text)]"
                aria-hidden="true"
              />
              <span>Tailored to Your Family Budget</span>
            </li>
          </ul>
          <div className="mt-5 space-y-1 text-sm font-semibold text-[var(--ink-primary)]">
            <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Event Management Contact
            </p>
            <div>
              <a
                href="tel:+919291456431"
                className="underline decoration-[var(--accent-gold)] underline-offset-4 hover:text-[var(--accent-gold-text)]"
              >
                9291456431
              </a>
            </div>
            <div>
              <a
                href="tel:+918184950531"
                className="underline decoration-[var(--accent-gold)] underline-offset-4 hover:text-[var(--accent-gold-text)]"
              >
                8184950531
              </a>
            </div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/event-management" className="lp-btn lp-btn-secondary">
              Enquire About Events
            </Link>
            <Link href="/contact" className="lp-btn lp-btn-quiet">
              Contact Our Team
            </Link>
          </div>
        </div>
      </section>

      {/* 7. Communities & Languages Band */}
      <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
        <div className="lp-container grid items-center gap-8 py-12 sm:py-14 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="lp-eyebrow">Inclusive &amp; Respectful</p>
            <h2 className="mt-2">All Hindu Castes · All Christian Denominations</h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">
              Serving families across Telangana, Andhra Pradesh, and India with multilingual desk
              support in English, తెలుగు (Telugu), and हिन्दी (Hindi).
            </p>
          </div>
          <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
            <Link href={ctaHref} className="lp-btn lp-btn-primary">
              <span>{isMemberSignedIn ? "Open My Account" : "Register Free"}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link href="/contact" className="lp-btn lp-btn-secondary">
              Visit Vidya Nagar Office
            </Link>
          </div>
        </div>
      </section>

      {/* 8. Success Stories (only if real approved stories exist) */}
      {stories.length > 0 ? (
        <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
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

      {/* 9. Final Call to Action */}
      <section className="lp-container py-14 sm:py-16">
        <div className="lp-card overflow-hidden border-[var(--accent-gold-light)] bg-[var(--bg-surface)] lg:grid lg:grid-cols-12 lg:items-center">
          <div className="p-8 sm:p-12 lg:col-span-6">
            <p className="lp-eyebrow">Begin Today</p>
            <h2 className="mt-2 max-w-xl">
              Your Journey Towards a Meaningful Connection Begins Here
            </h2>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-[var(--ink-secondary)]">
              Create your family profile in minutes, speak personally with our verification desk,
              and discover compatible matches with complete privacy.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href={ctaHref} className="lp-btn lp-btn-primary">
                <span>Create Your Profile</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/login" className="lp-btn lp-btn-secondary">
                Existing Member Sign In
              </Link>
            </div>
          </div>
          <div className="hidden lg:col-span-6 lg:flex lg:items-center lg:justify-center lg:p-6">
            <Image
              src="/images/wedding-couple.jpg"
              alt="Couple celebrating beneath floral wedding mandap"
              width={1024}
              height={534}
              quality={85}
              sizes="(min-width: 1024px) 640px, 100vw"
              className="h-auto w-full rounded-xl object-contain"
            />
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
