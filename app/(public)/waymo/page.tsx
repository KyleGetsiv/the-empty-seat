// The Waymo deep dive: the Waymo-first page that was the homepage until
// 2026-12-22 (plans/lane-7-home-scoreboard.md). The site's shell comes from
// the (public) layout.
//
// Order (lane 65, the owner's ask of 2026-12-29): the big weekly ride count,
// then the ribbon of three figures (the ride count is not repeated there),
// then links to the sections, then the sections. Financials is a section of
// its own with a button to the financials page. Vehicles (lane 66c) sits
// after Operations.

import { DeepDiveTitle } from "@/components/deepdive/DeepDiveTitle";
import { deepDiveForCompany } from "@/lib/deep-dives";
import { Thesis } from "@/components/sections/Thesis";
import { KeyStats } from "@/components/sections/KeyStats";
import { NationalTrajectory } from "@/components/sections/NationalTrajectory";
import { Operations } from "@/components/sections/Operations";
import { RecentMilestones } from "@/components/sections/RecentMilestones";
import { SectionNav } from "@/components/sections/SectionNav";
import { WaymoFinancialsTeaser } from "@/components/sections/WaymoFinancialsTeaser";
import { Container } from "@/components/ui/Container";
import { Vehicles } from "@/components/deepdive/Vehicles";
import { getVehiclesForCompanySlug, headerVehicle } from "@/lib/vehicles";
import { ribbonTiles } from "@/lib/waymo-financial-ribbon";
import { getWaymoRevenueBuild } from "@/lib/waymo-revenue-data";
import { unitRides, unitVehicles } from "@/lib/waymo-unit-economics";
import { getWaymoUtilization } from "@/lib/waymo-utilization-data";
import { PAGE_COPY } from "@/lib/page-copy";

export const revalidate = 3600;

export const metadata = {
  title: "Waymo | The Empty Seat",
  description: "Waymo's ride volumes, cities and milestones over time, from regulator filings and company disclosures.",
};

export default async function WaymoDeepDive() {
  // The vehicles on file. With none, the section and its link are left off.
  const vehicles = await getVehiclesForCompanySlug("waymo");
  // The Financials ribbon: the same reads and the same arithmetic as the
  // financials page, at its starting inputs, so the two cannot disagree.
  const build = await getWaymoRevenueBuild();
  const use = await getWaymoUtilization(build.used);
  const dive = deepDiveForCompany("waymo");
  const tiles = ribbonTiles(build.used, unitVehicles(vehicles), unitRides(use.points));
  return (
    <>
      <section className="border-b border-border">
        <Container className="py-16 sm:py-20">
          <DeepDiveTitle name={dive?.name ?? "Waymo"} under={dive?.under ?? null} vehicle={headerVehicle("waymo", vehicles)} />
        </Container>
      </section>
      <KeyStats />
      <section className="border-b border-border">
        <Container className="py-6">
          <SectionNav
            label={PAGE_COPY.waymoSections.navLabel}
            links={[
              { id: "trajectory", label: PAGE_COPY.waymoSections.trajectory },
              { id: "operations", label: PAGE_COPY.waymoSections.operations },
              ...(vehicles.length > 0 ? [{ id: "vehicles-heading", label: PAGE_COPY.waymoSections.vehicles }] : []),
              { id: "milestones", label: PAGE_COPY.waymoSections.milestones },
              { id: "financials", label: PAGE_COPY.waymoSections.financials },
            ]}
          />
        </Container>
      </section>
      <Thesis />
      <NationalTrajectory />
      <Operations />
      {vehicles.length > 0 && (
        <div className="border-b border-border">
          <Container className="py-20 sm:py-28">
            <Vehicles vehicles={vehicles} variant="waymo" />
          </Container>
        </div>
      )}
      <RecentMilestones />
      <WaymoFinancialsTeaser tiles={tiles} />
    </>
  );
}
