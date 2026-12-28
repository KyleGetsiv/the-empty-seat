// lib/changelog.ts
// The public change log as a page: rows from public_changes (migration
// 0023) turned into entries a reader can scan. Spec: plans/lane-40-changelog.md.
//
// Pure: no I/O, no clock. The log has no foreign keys by design, so every
// lookup here is lenient: a company, source or document that is gone leaves
// a blank, never an error.

import type { Measure, Scoreboard } from "@/lib/scoreboard";

export interface ChangeRow {
  id: string;
  changed_at: string;
  table_name: string;
  record_id: string;
  company_id: string | null;
  program_id: string | null;
  earnings_event_id: string | null;
  subject: string;
  field: string;
  old_value: string | null;
  new_value: string | null;
  as_of: string | null;
  source_id: string | null;
  source_tier: string | null;
  kind: string;
}

export interface ChangeLookups {
  companies: ReadonlyMap<string, { name: string }>;
  // Every program, and the ranked program a company leads (a disclosed
  // metric is filed under the company; the scoreboard shows the program).
  programs: ReadonlyMap<string, { name: string; slug: string }>;
  programByCompany: ReadonlyMap<string, { name: string; slug: string }>;
  rankedSlugs: ReadonlySet<string>;
  sources: ReadonlyMap<string, { url: string }>;
  events: ReadonlyMap<string, { slug: string; label: string }>;
}

export type EntryKind = "New" | "Update" | "Correction" | "Removed";

export interface ChangelogEntry {
  id: string;
  kind: EntryKind;
  // The operator or company, linked to its profile when it has one.
  who: string;
  whoHref: string | null;
  // What moved: "Fleet size", "Austin: status", "Earnings quotes".
  what: string;
  whatHref: string | null;
  from: string | null;
  to: string | null;
  // The date the figure or status describes, for display.
  asOf: string | null;
  tier: string | null;
  sourceUrl: string | null;
  // A figure with no source on file: the change is listed, the numbers are
  // not shown. The same rule that keeps the figure off the scoreboard.
  withheld?: boolean;
  // Set on a line that gathers several log rows (quotes approved for one
  // document on one day): what the line is, independent of which rows are
  // in it. `id` is the newest row's and moves when a row is added; this
  // does not. The feed needs an identity that survives a later approval.
  groupKey?: string;
}

export interface ChangelogDay {
  date: string;
  entries: ChangelogEntry[];
}

const KIND: Record<string, EntryKind> = { added: "New", updated: "Update", corrected: "Correction", removed: "Removed" };

// A metric slug as the site labels the measure. Snapshot entries carry the
// same slugs (the trigger maps its columns), so both tables read alike.
const SUBJECT_LABEL: Record<string, string> = {
  fleet_size: "Fleet size",
  fleet_size_partial: "Fleet size (part)",
  cities_count: "Cities live",
  autonomous_miles_cumulative: "Autonomous miles",
  weekly_rides: "Rides per week",
  // The Texas DMV's count (lane 36). Named for what it is: an authorization,
  // not a fleet.
  tx_authorized_vehicles: "Vehicles authorized in Texas",
  snapshot: "Scoreboard figures",
};

export const SUBJECT_MEASURE: Record<string, Measure> = {
  fleet_size: "fleet_size",
  cities_count: "cities_live",
  autonomous_miles_cumulative: "driverless_miles",
  weekly_rides: "paid_rides",
};

const CITY_STATUS: Record<string, string> = {
  public: "open to the public",
  waitlist: "waitlist",
  employee: "employees only",
  announced: "announced",
  paused: "paused",
};

// The stored tier words, from both vocabularies the log can hold: a source
// tier (disclosed_metrics, cities) or a snapshot's disclosure_quality.
const TIER_WORD: Record<string, string> = {
  company_disclosed: "company",
  earnings_disclosed: "company",
  regulatory: "regulator",
  press_reported: "press",
  community_tracked: "community",
  estimated: "community",
};

export function tierWordFor(stored: string | null): string | null {
  return stored ? (TIER_WORD[stored] ?? null) : null;
}

function subjectLabel(subject: string): string {
  if (SUBJECT_LABEL[subject]) return SUBJECT_LABEL[subject];
  const words = subject.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Figure";
}

export function longDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function shortDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

function number(text: string | null): string | null {
  if (text === null) return null;
  const n = Number(text);
  return Number.isFinite(n) && text.trim() !== "" ? n.toLocaleString("en-US") : text;
}

// The columns that hold a figure: disclosed_metrics.value and the four
// scoreboard columns of a snapshot.
export const FIGURE_FIELDS: readonly string[] = ["value", "vehicle_count", "cities_serving_public", "autonomous_miles_cumulative", "weekly_rides"];
const FIGURE_FIELD_SET = new Set(FIGURE_FIELDS);

const DATE_FIELDS = new Set(["as_of", "snapshot_date", "status_as_of"]);
const SOURCE_FIELDS = new Set(["source_id", "status_source_id"]);

function operatorFor(row: ChangeRow, lookups: ChangeLookups): { who: string; whoHref: string | null } {
  const program = (row.program_id ? lookups.programs.get(row.program_id) : undefined) ?? (row.company_id ? lookups.programByCompany.get(row.company_id) : undefined);
  if (program) return { who: program.name, whoHref: lookups.rankedSlugs.has(program.slug) ? `/operators/${program.slug}` : null };
  const company = row.company_id ? lookups.companies.get(row.company_id) : undefined;
  return { who: company?.name ?? "An operator no longer on file", whoHref: null };
}

function entryFor(row: ChangeRow, lookups: ChangeLookups): ChangelogEntry {
  const kind = KIND[row.kind] ?? "Update";
  const { who, whoHref } = operatorFor(row, lookups);
  const base = {
    id: row.id,
    kind,
    who,
    whoHref,
    whatHref: null,
    asOf: row.as_of ? shortDate(row.as_of) : null,
    tier: tierWordFor(row.source_tier),
    sourceUrl: row.source_id ? (lookups.sources.get(row.source_id)?.url ?? null) : null,
  };

  if (row.table_name === "cities") {
    const city = row.subject;
    if (row.field === "status") return { ...base, what: `${city}: status`, from: row.old_value ? (CITY_STATUS[row.old_value] ?? row.old_value) : null, to: row.new_value ? (CITY_STATUS[row.new_value] ?? row.new_value) : null };
    if (DATE_FIELDS.has(row.field)) return { ...base, what: `${city}: status date`, from: row.old_value ? shortDate(row.old_value) : null, to: row.new_value ? shortDate(row.new_value) : null };
    return { ...base, what: `${city}: source`, from: null, to: row.new_value ? "a new source" : "no source" };
  }

  const label = subjectLabel(row.subject);
  if (DATE_FIELDS.has(row.field)) return { ...base, what: `${label}: date`, from: row.old_value ? shortDate(row.old_value) : null, to: row.new_value ? shortDate(row.new_value) : null };
  if (SOURCE_FIELDS.has(row.field)) return { ...base, what: `${label}: source`, from: null, to: row.new_value ? "a new source" : "no source" };
  if (row.field === "source_tier") return { ...base, what: `${label}: who stated it`, from: tierWordFor(row.old_value) ?? row.old_value, to: tierWordFor(row.new_value) ?? row.new_value };
  // A number is never shown without its source, here as on the scoreboard
  // (snapshotToCells and pickMetric both drop an unsourced figure). The log
  // table records the change either way; the page lists that it happened
  // and withholds the values.
  if (FIGURE_FIELD_SET.has(row.field) && !base.sourceUrl) return { ...base, what: label, from: null, to: null, asOf: null, withheld: true };
  return { ...base, what: label, from: number(row.old_value), to: number(row.new_value) };
}

// The log's rows as days of entries, newest first. Approvals of earnings
// quotes are gathered into one line per document, per company the quotes
// are about, per day, so an earnings backfill does not bury the figure
// changes. The line's "who" is the company quoted about; the document's
// label names who filed it.
export function buildChangelog(rows: readonly ChangeRow[], lookups: ChangeLookups): ChangelogDay[] {
  const sorted = [...rows].sort((a, b) => (a.changed_at < b.changed_at ? 1 : a.changed_at > b.changed_at ? -1 : a.id < b.id ? 1 : -1));
  const days = new Map<string, ChangelogEntry[]>();
  const mentionGroups = new Map<string, { entry: ChangelogEntry; count: number; verb: string }>();

  for (const row of sorted) {
    const date = row.changed_at.slice(0, 10);
    if (!days.has(date)) days.set(date, []);
    const list = days.get(date)!;

    if (row.table_name === "waymo_mentions") {
      const withdrawn = row.kind === "removed";
      const key = `${date}|${row.earnings_event_id ?? "none"}|${row.company_id ?? "none"}|${withdrawn ? "out" : "in"}`;
      const group = mentionGroups.get(key);
      if (group) {
        group.count++;
        group.entry.to = `${group.count} ${group.count === 1 ? "quote" : "quotes"} ${group.verb}`;
        continue;
      }
      const event = row.earnings_event_id ? lookups.events.get(row.earnings_event_id) : undefined;
      const company = row.company_id ? lookups.companies.get(row.company_id) : undefined;
      const verb = withdrawn ? "withdrawn" : "published";
      const entry: ChangelogEntry = {
        id: row.id,
        kind: withdrawn ? "Removed" : "New",
        who: company?.name ?? "A company no longer on file",
        whoHref: null,
        what: event?.label ?? "Earnings quotes",
        whatHref: event ? `/earnings/${event.slug}` : null,
        from: null,
        to: `1 quote ${verb}`,
        asOf: null,
        tier: null,
        sourceUrl: null,
        groupKey: key,
      };
      mentionGroups.set(key, { entry, count: 1, verb });
      list.push(entry);
      continue;
    }
    list.push(entryFor(row, lookups));
  }
  return [...days.entries()].map(([date, entries]) => ({ date, entries }));
}

// The day the log began (migration 0023 reached production). Nothing before
// it is listed, and the page says so, so an empty or short log is not read
// as "nothing ever changed". The feed uses it as its date when empty.
export const LOG_BEGAN = "2026-12-28";

export const CHANGED_WITHIN_DAYS = 30;

// Scoreboard cells whose shown figure was written in the last 30 days, as
// "slug:measure" keys. A cell is marked only when the log holds the very
// figure the cell shows (same number, same date): an older reading added
// late, or a figure for another scope, does not mark it.
export function changedCellKeys(rows: readonly ChangeRow[], lookups: ChangeLookups, board: Scoreboard, now: Date, days = CHANGED_WITHIN_DAYS): string[] {
  const since = now.getTime() - days * 86_400_000;
  const keys = new Set<string>();
  for (const row of rows) {
    if (row.kind === "removed" || !FIGURE_FIELD_SET.has(row.field)) continue;
    const at = new Date(row.changed_at).getTime();
    if (!Number.isFinite(at) || at < since || at > now.getTime()) continue;
    const measure = SUBJECT_MEASURE[row.subject];
    if (!measure) continue;
    const program = (row.program_id ? lookups.programs.get(row.program_id) : undefined) ?? (row.company_id ? lookups.programByCompany.get(row.company_id) : undefined);
    if (!program) continue;
    const cell = board.rows.find((r) => r.measure === measure)?.cells.find((c) => c.slug === program.slug)?.cell;
    if (!cell || cell.value === null) continue;
    if (Number(row.new_value) !== cell.value) continue;
    if (row.as_of !== cell.asOf) continue;
    keys.add(`${program.slug}:${measure}`);
  }
  return [...keys];
}
