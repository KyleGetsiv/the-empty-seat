// lib/landscape-figures.ts
// The landscape table's three columns that the scoreboard also shows
// (cities open to the public, vehicles, weekly rides), taken from the
// scoreboard's own cells where it has one. Pure and client-safe.
//
// Before 2026-12-26 the table read each program's snapshot alone. The
// snapshots date from August 2026; the scoreboard also reads the newer
// figures published since. The two pages, both in the site's navigation,
// said different things about the same operator on the same day: Waymo at
// 500K weekly rides and 3,000 vehicles here, 925,000 and 7,000 there.
// One rule now: where the scoreboard has a figure, this table shows that
// figure, with its own date when that differs from the row's.

import type { Measure, ScoreboardCell, SourceTier } from "@/lib/scoreboard";

export type LandscapeColumn = "cities" | "vehicles" | "weeklyRides";

export const MEASURE_FOR_COLUMN: Record<LandscapeColumn, Measure> = {
  cities: "cities_live",
  vehicles: "fleet_size",
  weeklyRides: "paid_rides",
};

export interface LandscapeFigure {
  value: number | null;
  // Shown with "~": a press report or an estimate.
  approx: boolean;
  // Set when the figure is the scoreboard's and is dated differently from
  // the row's snapshot, so the row's date badge does not speak for it.
  asOf: string | null;
  tier: SourceTier | null;
  fromScoreboard: boolean;
  // The scoreboard figure's own source, and what qualifies it: a floor or
  // an approximation the review recorded, and a scope narrower than the
  // whole service. A replacement never borrows the snapshot's badge or
  // source, and never loses its qualifier (Codex review, pull request 101).
  sourceUrl: string | null;
  qualifiers: string[];
  // True when the row's own badge (the snapshot's source, date and
  // quality) does not speak for this figure, so it must show its own.
  ownProvenance: boolean;
}

export interface SnapshotFigures {
  snapshot_date: string;
  source_url?: string | null;
  cities_serving_public: number | null;
  vehicle_count: number | null;
  weekly_rides: number | null;
  disclosure_quality: string;
}

const SNAPSHOT_FIELD: Record<LandscapeColumn, "cities_serving_public" | "vehicle_count" | "weekly_rides"> = {
  cities: "cities_serving_public",
  vehicles: "vehicle_count",
  weeklyRides: "weekly_rides",
};

const APPROX_QUALITY = new Set(["press_reported", "estimated"]);
const APPROX_TIER = new Set<SourceTier>(["press_reported", "community_tracked"]);

export interface ScoreboardFigureNotes {
  caveats?: Partial<Record<Measure, string>>;
  scopeNotes?: Partial<Record<Measure, string>>;
}

export function landscapeFigure(
  column: LandscapeColumn,
  snapshot: SnapshotFigures | null,
  cells: Partial<Record<Measure, ScoreboardCell>> | undefined,
  notes: ScoreboardFigureNotes = {},
): LandscapeFigure {
  const measure = MEASURE_FOR_COLUMN[column];
  const cell = cells?.[measure];
  if (cell && cell.value !== null) {
    const sameDate = !!snapshot && cell.asOf !== null && cell.asOf.slice(0, 10) === snapshot.snapshot_date.slice(0, 10);
    // The figure is the snapshot's own when it carries the snapshot's
    // source, or no date and no source of its own. Otherwise it came from
    // a later publication and shows where from.
    const sameSource = !!snapshot && (cell.sourceUrl === null ? cell.asOf === null || sameDate : cell.sourceUrl === (snapshot.source_url ?? null) && (cell.asOf === null || sameDate));
    return {
      value: cell.value,
      approx: column === "vehicles" && cell.tier !== null && APPROX_TIER.has(cell.tier),
      asOf: sameDate ? null : cell.asOf,
      tier: cell.tier,
      fromScoreboard: true,
      sourceUrl: cell.sourceUrl,
      qualifiers: [notes.caveats?.[measure], notes.scopeNotes?.[measure]].filter((q): q is string => typeof q === "string" && q.trim() !== ""),
      ownProvenance: !sameSource,
    };
  }
  // The scoreboard has nothing for this operator and measure (it is not a
  // ranked operator, or the figure is not disclosed): the snapshot stands.
  const value = snapshot ? snapshot[SNAPSHOT_FIELD[column]] : null;
  return {
    value,
    approx: column === "vehicles" && !!snapshot && APPROX_QUALITY.has(snapshot.disclosure_quality),
    asOf: null,
    tier: null,
    fromScoreboard: false,
    sourceUrl: null,
    qualifiers: [],
    ownProvenance: false,
  };
}
