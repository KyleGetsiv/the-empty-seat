// lib/data-export.ts
// The scoreboard as rows a spreadsheet or a model can read: one row per
// operator per measure, in the homepage's order, each with its date, tier,
// source and reviewed note. Spec: plans/lane-38-data-download.md.
//
// Pure: no I/O, no clock. It is given exactly what the homepage is given
// (ScoreboardLiveInput and the built Scoreboard), so a file cannot hold a
// figure the page does not, or miss one it does.

import { figureBound } from "@/lib/figure-bound";
import { TX_EXPLAIN } from "@/lib/texas-authorized";
import { SUPERVISION_LABEL } from "@/lib/landscape-types";
import { MEASURES, type Measure, type Scoreboard, type SourceTier } from "@/lib/scoreboard";
import { staleCellKeys, STALE_AFTER_DAYS, type ScoreboardLiveInput } from "@/lib/scoreboard-data";

export const LICENSE = {
  name: "Creative Commons Attribution 4.0 International (CC BY 4.0)",
  short: "CC BY 4.0",
  url: "https://creativecommons.org/licenses/by/4.0/",
  // What the license covers, said the same way on /data and in the JSON.
  scope:
    "The license covers this site's compilation: the selection of figures, the labels and the notes. The figures themselves are facts stated by the companies, regulators and publications named beside them, and quoted text remains the property of its publisher.",
} as const;

// The labels the homepage shows. The miles row holds each operator's own
// definition of autonomous miles, so it is not called driverless here either.
export const EXPORT_MEASURES: Record<Measure, { label: string; unit: string }> = {
  fleet_size: { label: "Fleet size", unit: "vehicles" },
  cities_live: { label: "Cities live", unit: "cities open to public riders" },
  driverless_miles: { label: "Autonomous miles", unit: "miles, cumulative" },
  paid_rides: { label: "Paid rides", unit: "rides per week" },
};

// What an "authorized" row covers, in the scope column.
export const TX_EXPORT_SCOPE = "vehicles authorized in Texas (not vehicles in service)";

export const TIER_NAME: Record<SourceTier, string> = {
  company_disclosed: "company",
  regulatory: "regulator",
  press_reported: "press",
  community_tracked: "community",
};

// "figure": a number is shown. "not disclosed": nothing on file. "withheld":
// a number is on file with no source, so it is not shown. "partial": a number
// that covers only part of the measure, shown under a "not disclosed" cell.
// "authorized": a state regulator's count of vehicles a company has
// authorized. Related to fleet size and not a fleet size (lane 36).
export type ExportStatus = "figure" | "not disclosed" | "withheld" | "partial" | "authorized";

export interface ExportRow {
  operator: string;
  operator_slug: string;
  measure: Measure;
  measure_label: string;
  status: ExportStatus;
  // null unless status is "figure", "partial" or "authorized". Never zero for a blank.
  value: number | null;
  // Whether the source gave a floor or a rounded number. null without a value.
  bound: "exact" | "floor" | "approximate" | null;
  unit: string;
  // What the number covers when that is narrower than the measure.
  scope: string | null;
  // Set on the miles row when the program does not run fully driverless.
  supervision: string | null;
  date: string | null;
  // "as of": the date the figure describes. "recorded": the day it was
  // entered here, which can be later than the disclosure.
  date_meaning: "as of" | "recorded" | null;
  source_tier: string | null;
  source_url: string | null;
  source_title: string | null;
  source_publisher: string | null;
  note: string | null;
  older_than_100_days: boolean | null;
  leads_row: boolean;
}

export interface SourceInfo {
  title: string;
  publisher: string;
}

function blank(operator: string, slug: string, measure: Measure, status: ExportStatus): ExportRow {
  return {
    operator,
    operator_slug: slug,
    measure,
    measure_label: EXPORT_MEASURES[measure].label,
    status,
    value: null,
    bound: null,
    unit: EXPORT_MEASURES[measure].unit,
    scope: null,
    supervision: null,
    date: null,
    date_meaning: null,
    source_tier: null,
    source_url: null,
    source_title: null,
    source_publisher: null,
    note: null,
    older_than_100_days: null,
    leads_row: false,
  };
}

// today decides what counts as old, as on the page. sources maps a source
// URL to its title and publisher; a URL missing from it leaves those blank.
export function scoreboardExportRows(
  input: ScoreboardLiveInput,
  board: Scoreboard,
  today: string,
  sources: ReadonlyMap<string, SourceInfo> = new Map(),
): ExportRow[] {
  const stale = new Set(staleCellKeys(input.ranked, today, STALE_AFTER_DAYS));
  const withheld = new Set(input.withheld);
  const asOf = new Set(input.asOfCells);
  const rows: ExportRow[] = [];

  for (const column of board.columns) {
    for (const measure of MEASURES) {
      const row = board.rows.find((r) => r.measure === measure);
      const entry = row?.cells.find((c) => c.slug === column.slug);
      const cell = entry?.cell ?? { value: null, asOf: null, tier: null, sourceUrl: null };
      const key = `${column.slug}:${measure}`;
      const supervision = input.supervision[column.slug];
      const supervisionNote =
        measure === "driverless_miles" && supervision && supervision !== "driverless" ? SUPERVISION_LABEL[supervision].toLowerCase() : null;

      if (cell.value === null) {
        rows.push(blank(column.name, column.slug, measure, withheld.has(key) ? "withheld" : "not disclosed"));
      } else {
        const note = input.caveats[column.slug]?.[measure] ?? null;
        const scope = input.scopeNotes[column.slug]?.[measure]?.replace(/^Scope:\s*/, "") ?? null;
        const source = cell.sourceUrl ? sources.get(cell.sourceUrl) : undefined;
        rows.push({
          ...blank(column.name, column.slug, measure, "figure"),
          value: cell.value,
          bound: figureBound(note) ?? "exact",
          scope,
          supervision: supervisionNote,
          date: cell.asOf,
          date_meaning: cell.asOf ? (asOf.has(key) ? "as of" : "recorded") : null,
          source_tier: cell.tier ? TIER_NAME[cell.tier] : null,
          source_url: cell.sourceUrl,
          source_title: source?.title ?? null,
          source_publisher: source?.publisher ?? null,
          note,
          older_than_100_days: stale.has(key),
          leads_row: entry?.isLeader ?? false,
        });
      }

      // What is known of a figure that is not disclosed as a whole. Its own
      // row, straight after the empty one; it never fills or ranks the cell.
      const partial = cell.value === null ? input.partials[column.slug]?.[measure] : undefined;
      if (partial) {
        const source = sources.get(partial.sourceUrl);
        rows.push({
          ...blank(column.name, column.slug, measure, "partial"),
          value: partial.value,
          bound: figureBound(partial.notes) ?? "exact",
          scope: partial.covers,
          date: partial.asOf,
          date_meaning: "as of",
          source_tier: TIER_NAME[partial.tier],
          source_url: partial.sourceUrl,
          source_title: source?.title ?? null,
          source_publisher: source?.publisher ?? null,
          note: partial.notes,
          older_than_100_days: null,
          leads_row: false,
        });
      }

      // The Texas DMV's count of authorized vehicles: its own row after the
      // fleet rows, for every operator that has one. It never fills, ranks
      // or leads the measure.
      const texas = measure === "fleet_size" ? input.authorized[column.slug] : undefined;
      if (texas) {
        const source = sources.get(texas.sourceUrl);
        rows.push({
          ...blank(column.name, column.slug, measure, "authorized"),
          value: texas.value,
          bound: "exact",
          scope: TX_EXPORT_SCOPE,
          date: texas.asOf,
          date_meaning: "as of",
          source_tier: TIER_NAME.regulatory,
          source_url: texas.sourceUrl,
          source_title: source?.title ?? null,
          source_publisher: source?.publisher ?? null,
          note: TX_EXPLAIN,
          older_than_100_days: null,
          leads_row: false,
        });
      }
    }
  }
  return rows;
}

export const CSV_COLUMNS: readonly (keyof ExportRow)[] = [
  "operator",
  "operator_slug",
  "measure",
  "measure_label",
  "status",
  "value",
  "bound",
  "unit",
  "scope",
  "supervision",
  "date",
  "date_meaning",
  "source_tier",
  "source_url",
  "source_title",
  "source_publisher",
  "note",
  "older_than_100_days",
  "leads_row",
];

// One CSV field. Quoted when it holds a comma, a quote or a line break
// (RFC 4180). A text field that a spreadsheet would run as a formula gets a
// leading apostrophe, so a note beginning "=" or "+" stays text.
function csvField(v: string | number | boolean | null): string {
  if (v === null) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  if (typeof v === "boolean") return v ? "true" : "false";
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: readonly ExportRow[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const r of rows) lines.push(CSV_COLUMNS.map((c) => csvField(r[c])).join(","));
  return lines.join("\r\n") + "\r\n";
}

export interface ExportDocument {
  name: string;
  description: string;
  generated_at: string;
  license: { name: string; url: string; scope: string };
  site: string;
  page: string;
  methodology: string;
  how_to_read: string[];
  measures: { id: Measure; label: string; unit: string }[];
  operators: { slug: string; name: string; position: number; rows_led: number; measures_disclosed: number; profile: string }[];
  not_ranked: { slug: string; name: string }[];
  rows: ExportRow[];
}

export function toExportDocument(
  input: ScoreboardLiveInput,
  board: Scoreboard,
  rows: readonly ExportRow[],
  generatedAt: string,
  origin: string,
): ExportDocument {
  return {
    name: "The Empty Seat scoreboard",
    description:
      "Robotaxi operators compared on fleet size, cities live, autonomous miles and paid rides per week. Each figure carries its date, who stated it and a link to the source.",
    generated_at: generatedAt,
    license: { name: LICENSE.name, url: LICENSE.url, scope: LICENSE.scope },
    site: origin,
    page: `${origin}/`,
    methodology: `${origin}/methodology`,
    how_to_read: [
      "A row with status \"not disclosed\" has no value. It is never zero.",
      "A row with status \"withheld\" means a figure is on file without a source, so it is not shown.",
      "A row with status \"partial\" covers only what its scope says and does not stand for the whole measure.",
      "A row with status \"authorized\" is a state regulator's count of vehicles a company has authorized. It is not vehicles in service and not a fleet size. It never leads a row.",
      "source_tier says who stated the figure: company, regulator, press or community. Only company and regulator figures count as disclosed.",
      "There is no blended score. leads_row marks the highest figure on each measure; community figures never lead.",
      "The measures are each operator's own definitions and are not like for like. Read the note on each row.",
    ],
    measures: MEASURES.map((id) => ({ id, label: EXPORT_MEASURES[id].label, unit: EXPORT_MEASURES[id].unit })),
    operators: board.columns.map((c, i) => ({
      slug: c.slug,
      name: c.name,
      position: i + 1,
      rows_led: c.rowsLed,
      measures_disclosed: c.disclosedCount,
      profile: `${origin}/operators/${c.slug}`,
    })),
    not_ranked: input.emerging.map((e) => ({ slug: e.slug, name: e.name })),
    rows: [...rows],
  };
}

function longDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// A plain-text citation for the dataset. The reader adds the date they
// retrieved it; the figure dates say what the data describes.
export function datasetCitation(range: { oldest: string; newest: string } | null, origin: string): string {
  const dated = range
    ? range.oldest === range.newest
      ? ` Figures dated ${longDate(range.newest)}.`
      : ` Figures dated ${longDate(range.oldest)} to ${longDate(range.newest)}.`
    : "";
  return `The Empty Seat. "Who is ahead: robotaxi operators compared."${dated} ${origin}/data. Licensed ${LICENSE.short}.`;
}
