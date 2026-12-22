export const MEASURES = [
  "fleet_size",
  "cities_live",
  "driverless_miles",
  "paid_rides",
] as const;

export type Measure = (typeof MEASURES)[number];
export type SourceTier =
  | "company_disclosed"
  | "regulatory"
  | "press_reported"
  | "community_tracked";

export interface ScoreboardCell {
  value: number | null;
  asOf: string | null;
  tier: SourceTier | null;
  sourceUrl: string | null;
}

export interface ScoreboardOperator {
  slug: string;
  name: string;
  cells: Record<Measure, ScoreboardCell>;
}

export interface ScoreboardColumn extends ScoreboardOperator {
  leadingMeasures: Measure[];
  rowsLed: number;
  disclosedCount: number;
  isOverallLeader: boolean;
}

function eligibleValue(cell: ScoreboardCell): number | null {
  return cell.tier === "community_tracked" ? null : cell.value;
}

export function buildScoreboard(
  operators: readonly ScoreboardOperator[],
): ScoreboardColumn[] {
  const best = new Map<Measure, number>();
  for (const { cells } of operators) {
    for (const measure of MEASURES) {
      const value = eligibleValue(cells[measure]);
      if (value !== null && value > (best.get(measure) ?? -Infinity)) {
        best.set(measure, value);
      }
    }
  }

  const columns = operators.map((operator) => {
    const leadingMeasures = MEASURES.filter((measure) => {
      const value = eligibleValue(operator.cells[measure]);
      return value !== null && value === best.get(measure);
    });
    const disclosedCount = MEASURES.filter((measure) => {
      const { value, tier } = operator.cells[measure];
      return (
        value !== null && (tier === "company_disclosed" || tier === "regulatory")
      );
    }).length;

    return {
      ...operator,
      leadingMeasures,
      rowsLed: leadingMeasures.length,
      disclosedCount,
      isOverallLeader: false,
    };
  });

  columns.sort((a, b) => {
    if (a.rowsLed !== b.rowsLed) return b.rowsLed - a.rowsLed;
    const aRides = eligibleValue(a.cells.paid_rides) ?? -Infinity;
    const bRides = eligibleValue(b.cells.paid_rides) ?? -Infinity;
    if (aRides !== bRides) return bRides - aRides;
    return a.name.localeCompare(b.name, "en");
  });

  if (columns[0]?.rowsLed > 0) columns[0].isOverallLeader = true;
  return columns;
}
