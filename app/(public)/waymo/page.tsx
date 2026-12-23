// The Waymo deep dive: the Waymo-first page that was the homepage until
// 2026-12-22 (plans/lane-7-home-scoreboard.md). Same sections, same data,
// same anchors. The site's shell comes from the (public) layout.

import { ThesisHero } from "@/components/sections/ThesisHero";
import { Thesis } from "@/components/sections/Thesis";
import { KeyStats } from "@/components/sections/KeyStats";
import { NationalTrajectory } from "@/components/sections/NationalTrajectory";
import { Operations } from "@/components/sections/Operations";
import { RecentMilestones } from "@/components/sections/RecentMilestones";

export const revalidate = 3600;

export const metadata = {
  title: "Waymo | The Empty Seat",
  description: "Waymo's ride volumes, cities and milestones over time, from regulator filings and company disclosures.",
};

export default function WaymoDeepDive() {
  return (
    <>
      <ThesisHero />
      <Thesis />
      <KeyStats />
      <NationalTrajectory />
      <Operations />
      <RecentMilestones />
    </>
  );
}
