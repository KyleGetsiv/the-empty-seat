// The Zoox deep dive. Spec: plans/lane-34-deep-dives.md.

import { notFound } from "next/navigation";
import { MilesSplit } from "@/components/cpuc/MilesSplit";
import { OperatorDeepDive } from "@/components/deepdive/OperatorDeepDive";
import { RegulatorQuarters } from "@/components/deepdive/RegulatorQuarters";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { getPilotCpucMiles } from "@/lib/cpuc-miles-data";
import { DEEP_DIVE_COPY, getMilestonesForCompany, quarterRowsFor } from "@/lib/deep-dives";
import { getCpucComparison } from "@/lib/landscape";
import { ownerTextOrDraft } from "@/lib/methodology";
import { PAGE_COPY } from "@/lib/page-copy";
import { getOperatorProfile } from "@/lib/operators";
import { getSiteContent } from "@/lib/site-content";
import { getVehiclesForCompany } from "@/lib/vehicles";

export const revalidate = 3600;

export const metadata = {
  title: "Zoox | The Empty Seat",
  description: "Zoox's cities, figures, California filings and milestones, with what Amazon does and does not disclose.",
};

// TODO: user to replace with final copy
const REGULATOR_NOTE =
  "California's utilities commission requires every permitted operator to file the same quarterly data. Zoox files in the pilot tier, which allows passengers but not fares. These are the only trip counts for Zoox that come from a regulator's own file.";

export default async function ZooxDeepDive() {
  const profile = await getOperatorProfile("zoox");
  if (!profile) notFound();
  const [intro, gaps, series, milestones, miles, vehicles] = await Promise.all([
    getSiteContent(DEEP_DIVE_COPY.zoox.intro),
    getSiteContent(DEEP_DIVE_COPY.zoox.gaps),
    getCpucComparison(),
    getMilestonesForCompany(profile.leadCompanyId),
    getPilotCpucMiles("zoox"),
    getVehiclesForCompany(profile.leadCompanyId),
  ]);
  const quarters = quarterRowsFor(series, "zoox");
  // The chart draws only Zoox's quarters, and only those the table lists, so
  // every point on it has its filing linked beside it. Waymo's line, drawn
  // for scale on the landscape page, is left off: its points carry no
  // filing link through this loader (Codex review, pull request 121).
  const listed = new Set(quarters.rows.map((r) => r.quarter));
  const charted = series.filter((s) => s.key === "zoox").map((s) => ({ ...s, points: s.points.filter((p) => listed.has(p.quarter)) }));
  return (
    <OperatorDeepDive
      profile={profile}
      today={new Date().toISOString().slice(0, 10)}
      intro={ownerTextOrDraft(intro, COPY_DRAFTS.deepdive_zoox_intro)}
      gaps={ownerTextOrDraft(gaps, COPY_DRAFTS.deepdive_zoox_gaps)}
      milestones={milestones}
      vehicles={vehicles}
      regulatorHasQuarters={quarters.rows.length > 0}
      regulator={
        <>
          <RegulatorQuarters name="Zoox" series={charted} rows={quarters.rows} withheld={quarters.withheld} note={REGULATOR_NOTE} />
          <MilesSplit name="Zoox" quarters={miles.quarters} leftOut={miles.leftOut} permit={PAGE_COPY.cpucMiles.zooxPermit} className="mt-12" />
        </>
      }
    />
  );
}
