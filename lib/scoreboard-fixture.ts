// lib/scoreboard-fixture.ts
// FIXTURE DATA for the scoreboard preview page. Every operator is invented
// and every number is a round invented figure. Never put a real operator
// name or a real figure in this file: the preview must not be mistakable for
// research. Spec: plans/bakeoff-a-scoreboard.md.

import type { ScoreboardOperatorInput, ScoreboardCell, SourceTier } from "@/lib/scoreboard";

const SOURCE = "https://example.com/fixture-source";

function cell(value: number, tier: SourceTier, asOf: string, withSource = true): ScoreboardCell {
  return { value, tier, asOf, sourceUrl: withSource ? SOURCE : null };
}

export const SCOREBOARD_FIXTURE: ScoreboardOperatorInput[] = [
  {
    slug: "operator-a",
    name: "Operator A",
    cells: {
      fleet_size: cell(3000, "company_disclosed", "2026-10-01"),
      cities_live: cell(12, "company_disclosed", "2026-10-01"),
      driverless_miles: cell(200000000, "company_disclosed", "2026-09-30"),
      paid_rides: cell(400000, "company_disclosed", "2026-10-01"),
    },
  },
  {
    slug: "operator-b",
    name: "Operator B",
    cells: {
      // A community-tracked estimate larger than every disclosed fleet: shown
      // with its label, never bold.
      fleet_size: cell(5000, "community_tracked", "2026-11-15"),
      cities_live: cell(8, "press_reported", "2026-11-01", false),
      driverless_miles: cell(15000000, "company_disclosed", "2026-09-30"),
      // paid_rides not disclosed
    },
  },
  {
    slug: "operator-c",
    name: "Operator C",
    cells: {
      fleet_size: cell(2500, "company_disclosed", "2026-09-30"),
      // Ties Operator A on cities: both are bold.
      cities_live: cell(12, "regulatory", "2026-10-15"),
      // driverless_miles not disclosed
      paid_rides: cell(250000, "press_reported", "2026-08-01", false),
    },
  },
  {
    slug: "operator-d",
    name: "Operator D",
    cells: {
      fleet_size: cell(1000, "regulatory", "2026-12-01"),
      cities_live: cell(3, "company_disclosed", "2026-11-01"),
      driverless_miles: cell(40000000, "company_disclosed", "2026-09-30"),
      paid_rides: cell(100000, "company_disclosed", "2026-09-30"),
    },
  },
  {
    slug: "operator-e",
    name: "Operator E",
    cells: {
      fleet_size: cell(150, "press_reported", "2026-11-01", false),
      cities_live: cell(2, "company_disclosed", "2026-12-01"),
    },
  },
  {
    slug: "operator-f",
    name: "Operator F",
    // Discloses nothing at all.
    cells: {},
  },
];
