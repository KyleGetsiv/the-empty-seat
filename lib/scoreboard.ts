// lib/scoreboard.ts
// Ordering logic for the "who is ahead" table: operators as columns, four
// measures as rows, the leader of each row marked, the operator that leads
// the most rows first. Spec: plans/bakeoff-a-scoreboard.md.
//
// Pure: no I/O, no clock, inputs not mutated. There is deliberately no
// blended score; column order is FIRST_COLUMNS, then rows led.

export const MEASURES = ["fleet_size", "cities_live", "driverless_miles", "paid_rides"] as const;
export type Measure = (typeof MEASURES)[number];

export type SourceTier = "company_disclosed" | "regulatory" | "press_reported" | "community_tracked";

export interface ScoreboardCell {
  // null means not disclosed. It is never zero and never leads a row.
  value: number | null;
  asOf: string | null; // ISO date
  tier: SourceTier | null;
  sourceUrl: string | null;
}

export interface ScoreboardOperatorInput {
  slug: string;
  name: string;
  // A measure with no entry is treated as not disclosed.
  cells: Partial<Record<Measure, ScoreboardCell>>;
}

export interface ScoreboardColumn {
  slug: string;
  name: string;
  // Rows this operator leads, counting ties.
  rowsLed: number;
  // Measures with a value in the company_disclosed or regulatory tier.
  disclosedCount: number;
  // True only for the first column, and only if it leads at least one row.
  isOverallLeader: boolean;
}

export interface ScoreboardRowCell {
  slug: string;
  cell: ScoreboardCell;
  isLeader: boolean;
}

export interface ScoreboardRow {
  measure: Measure;
  // Slugs of the operators that lead this row; empty when nothing is eligible.
  leaders: string[];
  // In column order.
  cells: ScoreboardRowCell[];
}

export interface Scoreboard {
  columns: ScoreboardColumn[];
  rows: ScoreboardRow[];
}

const NOT_DISCLOSED: ScoreboardCell = { value: null, asOf: null, tier: null, sourceUrl: null };

function cellOf(op: ScoreboardOperatorInput, measure: Measure): ScoreboardCell {
  return op.cells[measure] ?? NOT_DISCLOSED;
}

// The value that may compete for a row, or null. Community-tracked figures
// are shown but never lead: they are estimates, and ranking on them would
// blend source tiers without saying so.
function eligibleValue(cell: ScoreboardCell): number | null {
  if (cell.value === null || !Number.isFinite(cell.value)) return null;
  if (cell.tier === "community_tracked") return null;
  return cell.value;
}

// The one definition of "disclosed" for the N of 4 grade, on the scoreboard
// and on a profile alike: a value the company or a regulator stands behind.
export function isDisclosed(cell: ScoreboardCell): boolean {
  return cell.value !== null && (cell.tier === "company_disclosed" || cell.tier === "regulatory");
}

// Which columns come first (the owner's decision of 2026-12-29: "I want
// Tesla and then Zoox to be just to the right of Waymo on the opening page
// scorecard. I know they may not be ahead of Baidu or Pony or WeRide. I do
// not care."). These programs take the first columns, in this order,
// wherever the rule would put them. Every other column follows by the rule:
// rows led, then paid rides, then name.
//
// The order is placement and ranks no one. Bold still marks each row's
// leader, rows led is still counted for every column, and the overall
// leader's mark goes to the operator that leads the most rows, whichever
// column it sits in.
export const FIRST_COLUMNS: readonly string[] = ["waymo-one", "tesla-robotaxi", "zoox"];

export function buildScoreboard(operators: readonly ScoreboardOperatorInput[]): Scoreboard {
  const leadersByMeasure = new Map<Measure, Set<string>>();
  for (const measure of MEASURES) {
    let best: number | null = null;
    for (const op of operators) {
      const v = eligibleValue(cellOf(op, measure));
      if (v !== null && (best === null || v > best)) best = v;
    }
    const leaders = new Set<string>();
    if (best !== null) {
      for (const op of operators) {
        if (eligibleValue(cellOf(op, measure)) === best) leaders.add(op.slug);
      }
    }
    leadersByMeasure.set(measure, leaders);
  }

  const byRule = operators.map((op) => ({
    op,
    rowsLed: MEASURES.filter((m) => leadersByMeasure.get(m)!.has(op.slug)).length,
    disclosedCount: MEASURES.filter((m) => isDisclosed(cellOf(op, m))).length,
    paidRides: eligibleValue(cellOf(op, "paid_rides")),
  }));

  byRule.sort((a, b) => {
    if (a.rowsLed !== b.rowsLed) return b.rowsLed - a.rowsLed;
    if (a.paidRides !== b.paidRides) {
      if (a.paidRides === null) return 1;
      if (b.paidRides === null) return -1;
      return b.paidRides - a.paidRides;
    }
    return a.op.name < b.op.name ? -1 : a.op.name > b.op.name ? 1 : 0;
  });

  // The overall leader is decided by the rule, before any column is placed.
  const overallLeader = byRule.length > 0 && byRule[0].rowsLed >= 1 ? byRule[0].op.slug : null;
  const first = FIRST_COLUMNS.map((slug) => byRule.find((r) => r.op.slug === slug)).filter((r): r is (typeof byRule)[number] => r !== undefined);
  const ranked = [...first, ...byRule.filter((r) => !FIRST_COLUMNS.includes(r.op.slug))];

  const columns: ScoreboardColumn[] = ranked.map((r) => ({
    slug: r.op.slug,
    name: r.op.name,
    rowsLed: r.rowsLed,
    disclosedCount: r.disclosedCount,
    isOverallLeader: r.op.slug === overallLeader,
  }));

  const rows: ScoreboardRow[] = MEASURES.map((measure) => {
    const leaders = leadersByMeasure.get(measure)!;
    return {
      measure,
      leaders: ranked.filter((r) => leaders.has(r.op.slug)).map((r) => r.op.slug),
      cells: ranked.map((r) => ({
        slug: r.op.slug,
        cell: { ...cellOf(r.op, measure) },
        isLeader: leaders.has(r.op.slug),
      })),
    };
  });

  return { columns, rows };
}
