import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { LandingHero } from "@/components/landing/LandingHero";
import { PlansSection } from "@/components/landing/PlansSection";
import type { LandingPlan } from "@/components/landing/PlanCard";
import { RolesStrip } from "@/components/landing/RolesStrip";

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
