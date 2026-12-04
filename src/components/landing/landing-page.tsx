import { LandingFooter } from "@/components/landing/landing-footer";
import { LandingHeader } from "@/components/landing/landing-header";
import { LandingHero } from "@/components/landing/landing-hero";
import { PlansSection } from "@/components/landing/plans-section";
import type { LandingPlan } from "@/components/landing/plan-card";
import { RolesStrip } from "@/components/landing/roles-strip";

type LandingPageProps = {
  plans: LandingPlan[];
};

export function LandingPage({ plans }: LandingPageProps) {
  return (
    <div className="flex min-h-screen flex-col bg-landing-surface font-sans text-landing-ink antialiased">
      <LandingHeader />
      <main className="flex-1">
        <LandingHero />
        <PlansSection plans={plans} />
        <RolesStrip />
      </main>
      <LandingFooter />
    </div>
  );
}
