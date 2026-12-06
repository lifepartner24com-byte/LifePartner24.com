import { notFound } from "next/navigation";
import { FraudNoticeCard, PublicShell } from "@/components/SiteChrome";
import { fetchBackendSsr } from "@/lib/backendClient";
import type { PublicPlanSummary } from "@/lib/contracts";
import { isTemporaryDeploymentMode } from "@/lib/deployment";
import { formatInrFromPaise } from "@/lib/format";
import { loadPublicShellContext } from "@/lib/publicShell";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  const { navVisibility, isMemberSignedIn, isAdminSignedIn, csrfToken } =
    await loadPublicShellContext();
  const plans = isTemporaryDeploymentMode()
    ? []
    : (await fetchBackendSsr<{ plans: PublicPlanSummary[] }>("/api/internal/ssr/public/plans")).plans;
  if (plans.length === 0 && !isTemporaryDeploymentMode()) {
    notFound();
  }

  return (
    <PublicShell
      navVisibility={navVisibility}
      isMemberSignedIn={isMemberSignedIn}
      isAdminSignedIn={isAdminSignedIn}
      csrfToken={csrfToken}
    >
      <div className="space-y-8">
        <header className="lp-card p-7 sm:p-10">
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">Membership Plans</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
            Applicable fees are shared only by our registration desk after your verification call.
          </p>
        </header>

        {isTemporaryDeploymentMode() ? (
          <div className="lp-card p-6 text-sm text-[var(--ink-secondary)]">
            Membership details are unavailable in this temporary public preview. No
            membership fees or payments are collected on this deployment.
          </div>
        ) : null}

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {plans.map((plan) => (
            <section
              key={plan.id}
              className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)]"
            >
              <div>
                <h2 className="font-display text-2xl font-semibold">{plan.name}</h2>
                <p className="mt-2 text-2xl font-bold text-[var(--accent-gold-text)]">
                  {formatInrFromPaise(plan.pricePaise)}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">
                  Validity: {plan.validityDays} days · GST handled offline per invoice policy
                </p>
                <ul className="mt-4 space-y-2 text-sm text-[var(--ink-secondary)]">
                  {plan.inclusions.map((inc, idx) => (
                    <li key={idx}>• {inc}</li>
                  ))}
                </ul>
              </div>
            </section>
          ))}
        </div>

        <FraudNoticeCard />
      </div>
    </PublicShell>
  );
}
