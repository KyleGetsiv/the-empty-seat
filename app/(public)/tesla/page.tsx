// The Tesla deep dive. Spec: plans/lane-34-deep-dives.md.

import { notFound } from "next/navigation";
import { OperatorDeepDive } from "@/components/deepdive/OperatorDeepDive";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { DEEP_DIVE_COPY, getMilestonesForCompany } from "@/lib/deep-dives";
import { ownerTextOrDraft } from "@/lib/methodology";
import { getOperatorProfile } from "@/lib/operators";
import { getSiteContent } from "@/lib/site-content";
import { getVehiclesForCompany } from "@/lib/vehicles";

export const revalidate = 3600;

export const metadata = {
  title: "Tesla Robotaxi | The Empty Seat",
  description: "Tesla's Robotaxi cities, figures, statements and milestones, with what the company does and does not disclose.",
};

export default async function TeslaDeepDive() {
  const profile = await getOperatorProfile("tesla-robotaxi");
  if (!profile) notFound();
  const [intro, gaps, milestones, vehicles] = await Promise.all([
    getSiteContent(DEEP_DIVE_COPY.tesla.intro),
    getSiteContent(DEEP_DIVE_COPY.tesla.gaps),
    getMilestonesForCompany(profile.leadCompanyId),
    getVehiclesForCompany(profile.leadCompanyId),
  ]);
  return (
    <OperatorDeepDive
      profile={profile}
      today={new Date().toISOString().slice(0, 10)}
      intro={ownerTextOrDraft(intro, COPY_DRAFTS.deepdive_tesla_intro)}
      gaps={ownerTextOrDraft(gaps, COPY_DRAFTS.deepdive_tesla_gaps)}
      milestones={milestones}
      vehicles={vehicles}
    />
  );
}
