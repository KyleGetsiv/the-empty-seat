// The Zoox deep dive. Spec: plans/lane-34-deep-dives.md.

import { notFound } from "next/navigation";
import { OperatorDeepDive } from "@/components/deepdive/OperatorDeepDive";
import { RegulatorQuarters } from "@/components/deepdive/RegulatorQuarters";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { DEEP_DIVE_COPY, getMilestonesForCompany, quarterRowsFor } from "@/lib/deep-dives";
import { getCpucComparison } from "@/lib/landscape";
import { ownerTextOrDraft } from "@/lib/methodology";
import { getOperatorProfile } from "@/lib/operators";
import { getSiteContent } from "@/lib/site-content";

export const revalidate = 3600;

export const metadata = {
  title: "Zoox | The Empty Seat",
  description: "Zoox's cities, figures, California filings and milestones, with what Amazon does and does not disclose.",
};

// TODO: user to replace with final copy
const REGULATOR_NOTE =
  "California's utilities commission requires every permitted operator to file the same quarterly data. Zoox files in the pilot tier, which allows passengers but not fares; Waymo files in the deployment tier, which allows both, and is drawn here for scale. These are the only trip counts for Zoox that come from a regulator's own file.";

export default async function ZooxDeepDive() {
  const profile = await getOperatorProfile("zoox");
  if (!profile) notFound();
  const [intro, gaps, series, milestones] = await Promise.all([
    getSiteContent(DEEP_DIVE_COPY.zoox.intro),
    getSiteContent(DEEP_DIVE_COPY.zoox.gaps),
    getCpucComparison(),
    getMilestonesForCompany(profile.leadCompanyId),
  ]);
  const quarters = quarterRowsFor(series, "zoox");
  // The chart draws only the quarters the table lists, so nothing is shown
  // without its filing.
  const listed = new Set(quarters.rows.map((r) => r.quarter));
  const charted = series
    .filter((s) => s.key === "zoox" || s.key === "waymo")
    .map((s) => (s.key === "zoox" ? { ...s, points: s.points.filter((p) => listed.has(p.quarter)) } : s));
  return (
    <OperatorDeepDive
      profile={profile}
      today={new Date().toISOString().slice(0, 10)}
      intro={ownerTextOrDraft(intro, COPY_DRAFTS.deepdive_zoox_intro)}
      gaps={ownerTextOrDraft(gaps, COPY_DRAFTS.deepdive_zoox_gaps)}
      milestones={milestones}
      regulator={
        <RegulatorQuarters name="Zoox" series={charted} rows={quarters.rows} withheld={quarters.withheld} note={REGULATOR_NOTE} />
      }
    />
  );
}
