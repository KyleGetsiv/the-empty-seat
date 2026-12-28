// lib/texas-authorized.ts
// The Texas DMV's count of authorized vehicles, shaped for the pages that
// show it. Spec: plans/lane-36-texas-dmv.md (part 36b).
//
// Pure: no I/O, no clock. Every function here applies the same filter, so
// no page can show a row another page would refuse: the figure must be the
// regulator's own (tier regulatory), scoped to Texas, sourced and positive.
//
// The number counts vehicles a company has AUTHORIZED under the state
// program. It is not vehicles in service and it is not a fleet size. Every
// label below says "authorized", and nothing here returns it as a fleet
// figure.

import type { MetricForScoreboard } from "@/lib/scoreboard-data";
import { TX_METRIC, TX_SCOPE } from "@/lib/scrapers/txdmv";

// One sentence, used wherever the figure appears, so the caveat cannot be
// dropped from one page and kept on another.
// TODO: user to replace with final copy
export const TX_EXPLAIN =
  "Vehicles the company has authorized under the Texas automated vehicle program, as counted by the Texas Department of Motor Vehicles. It is not the number in service and it is not a fleet size: a company can hold authorizations for vehicles that are parked, in testing or not yet delivered.";

export const TX_SHORT = "Authorized, not in service. Not a fleet size, and not ranked.";

export interface TexasPoint {
  asOf: string;
  value: number;
  sourceUrl: string;
  // The count in the report before this one, when there is one.
  previous: number | null;
}

interface RowLike {
  metric: string;
  value: number;
  as_of: string;
  source_tier: string;
  scope: string;
  source_url: string | null;
}

export function isTexasRow(m: RowLike): boolean {
  return (
    m.metric === TX_METRIC &&
    m.source_tier === "regulatory" &&
    m.scope.trim() === TX_SCOPE &&
    Number.isFinite(m.value) &&
    m.value > 0 &&
    /^\d{4}-\d{2}-\d{2}/.test(m.as_of) &&
    /^https?:\/\/\S+$/i.test((m.source_url ?? "").trim())
  );
}

// One company's reports, newest first, each with the count before it.
export function texasSeries(metrics: readonly MetricForScoreboard[]): TexasPoint[] {
  const rows = metrics.filter(isTexasRow).sort((a, b) => a.as_of.localeCompare(b.as_of));
  // One row per date (the table's unique key says so; this holds it anyway).
  const byDate = new Map(rows.map((r) => [r.as_of.slice(0, 10), r]));
  const ordered = [...byDate.values()];
  return ordered
    .map((r, i) => ({ asOf: r.as_of.slice(0, 10), value: r.value, sourceUrl: r.source_url!.trim(), previous: i > 0 ? ordered[i - 1].value : null }))
    .reverse();
}

// The newest report only, for the line under a scoreboard cell.
export function texasLatest(metrics: readonly MetricForScoreboard[]): TexasPoint | null {
  return texasSeries(metrics)[0] ?? null;
}

export function changeText(point: TexasPoint): string {
  if (point.previous === null) return "first report on file";
  const diff = point.value - point.previous;
  if (diff === 0) return "no change";
  return `${diff > 0 ? "+" : "-"}${Math.abs(diff).toLocaleString("en-US")}`;
}

// --- The comparison across companies, for /fleet ---------------------------

export interface TexasCompanyRow extends RowLike {
  company: string;
}

export interface TexasMatrix {
  // Report dates, newest first.
  dates: { asOf: string; sourceUrl: string }[];
  // Companies, largest newest count first.
  companies: { name: string; values: (number | null)[] }[];
  // Reports on file beyond the ones shown.
  olderReports: number;
}

export const TX_MATRIX_DATES = 6;

export function texasMatrix(rows: readonly TexasCompanyRow[], maxDates = TX_MATRIX_DATES): TexasMatrix | null {
  const usable = rows.filter(isTexasRow);
  if (usable.length === 0) return null;
  const sourceByDate = new Map<string, string>();
  for (const r of usable) if (!sourceByDate.has(r.as_of.slice(0, 10))) sourceByDate.set(r.as_of.slice(0, 10), r.source_url!.trim());
  const allDates = [...sourceByDate.keys()].sort().reverse();
  const dates = allDates.slice(0, maxDates).map((asOf) => ({ asOf, sourceUrl: sourceByDate.get(asOf)! }));
  const byCompany = new Map<string, Map<string, number>>();
  for (const r of usable) {
    const name = r.company.trim();
    if (!name) continue;
    if (!byCompany.has(name)) byCompany.set(name, new Map());
    byCompany.get(name)!.set(r.as_of.slice(0, 10), r.value);
  }
  const companies = [...byCompany.entries()]
    .map(([name, values]) => ({ name, values: dates.map((d) => values.get(d.asOf) ?? null) }))
    // A company in none of the shown reports is left out of this table.
    .filter((c) => c.values.some((v) => v !== null))
    .sort((a, b) => (b.values.find((v) => v !== null) ?? 0) - (a.values.find((v) => v !== null) ?? 0) || a.name.localeCompare(b.name));
  return { dates, companies, olderReports: Math.max(0, allDates.length - dates.length) };
}
