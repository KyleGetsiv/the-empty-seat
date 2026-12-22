import type { ScoreboardCell, ScoreboardOperator, SourceTier } from "./scoreboard";

const missing: ScoreboardCell = {
  value: null,
  asOf: null,
  tier: null,
  sourceUrl: null,
};

function figure(value: number, tier: SourceTier): ScoreboardCell {
  return {
    value,
    tier,
    asOf: "2026-09-30",
    sourceUrl: `https://example.com/#${tier}`,
  };
}

export const scoreboardFixture: ScoreboardOperator[] = [
  {
    slug: "operator-a",
    name: "Operator A",
    cells: {
      fleet_size: figure(800, "regulatory"),
      cities_live: figure(20, "company_disclosed"),
      driverless_miles: figure(3_000_000, "company_disclosed"),
      paid_rides: figure(500_000, "press_reported"),
    },
  },
  {
    slug: "operator-b",
    name: "Operator B",
    cells: {
      fleet_size: figure(600, "press_reported"),
      cities_live: figure(10, "company_disclosed"),
      driverless_miles: missing,
      paid_rides: figure(300_000, "regulatory"),
    },
  },
  {
    slug: "operator-c",
    name: "Operator C",
    cells: {
      fleet_size: figure(1_200, "regulatory"),
      cities_live: figure(15, "company_disclosed"),
      driverless_miles: figure(4_000_000, "regulatory"),
      paid_rides: figure(800_000, "company_disclosed"),
    },
  },
  {
    slug: "operator-d",
    name: "Operator D",
    cells: {
      fleet_size: figure(1_500, "community_tracked"),
      cities_live: figure(10, "regulatory"),
      driverless_miles: figure(5_000_000, "company_disclosed"),
      paid_rides: figure(600_000, "company_disclosed"),
    },
  },
  {
    slug: "operator-e",
    name: "Operator E",
    cells: {
      fleet_size: figure(400, "company_disclosed"),
      cities_live: figure(5, "regulatory"),
      driverless_miles: figure(1_000_000, "press_reported"),
      paid_rides: missing,
    },
  },
  {
    slug: "operator-f",
    name: "Operator F",
    cells: {
      fleet_size: missing,
      cities_live: figure(5, "press_reported"),
      driverless_miles: missing,
      paid_rides: figure(100_000, "community_tracked"),
    },
  },
];
