// lib/city-pages.ts
// City pages: which cities get one, and what each says.
// Spec: plans/lane-9-city-pages.md. The pure functions come first and are
// tested without a database; the read is at the bottom.

import { CITY_STATUS_LABEL, CITY_STATUS_ORDER, isRankedSlug } from "@/lib/operators";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export const CITY_PAGE_COUNT = 5;

// Statuses in which an operator carries public riders.
const CARRYING = new Set(["public", "waitlist"]);

export interface CityRow {
  name: string;
  metro_area: string | null;
  country: string;
  status: string;
  launch_date: string | null;
  public_access_date: string | null;
  service_area_sq_mi: number | null;
  status_as_of: string | null;
  status_source_tier: string | null;
  company: { slug: string; display_name: string };
  program: { slug: string; display_name: string } | null;
  status_source: { url: string; publisher: string; title: string } | null;
  // Migration 0022: a human driver is in every car of this service here.
  human_driver?: boolean | null;
}

export interface CityOperator {
  name: string;
  // Path of the operator's profile, when it has one.
  href: string | null;
  // The place name this operator's row uses, when it differs from the page's.
  recordedAs: string | null;
  status: string;
  statusLabel: string;
  statusExplain: string | null;
  // A human drives every car of this service here (lane 17). Shown with a
  // mark, and never counted among operators carrying riders driverless.
  humanDriver: boolean;
  launch_date: string | null;
  public_access_date: string | null;
  // A status is sourced only with a source, a date and a tier (migration
  // 0020): all three, or it is the site's own record.
  source: { url: string; publisher: string; asOf: string; tier: CityTier } | null;
}

// The four kinds of evidence, as everywhere else on the site.
export const CITY_TIERS = ["company_disclosed", "regulatory", "press_reported", "community_tracked"] as const;
export type CityTier = (typeof CITY_TIERS)[number];
export const CITY_TIER_LABEL: Record<CityTier, string> = {
  company_disclosed: "company disclosed",
  regulatory: "regulator filing",
  press_reported: "press report",
  community_tracked: "community tracked",
};
// A company's own statement or a regulator's record. Only these are counted
// and ranked; a press report or a community tracker is shown beside them,
// labeled, and said separately, so no count mixes kinds of evidence.
const CONFIRMED: ReadonlySet<string> = new Set(["company_disclosed", "regulatory"]);

function evidence(r: CityRow): CityOperator["source"] {
  if (!r.status_source || !r.status_as_of || !r.status_source_tier) return null;
  if (!(CITY_TIERS as readonly string[]).includes(r.status_source_tier)) return null;
  return { url: r.status_source.url, publisher: r.status_source.publisher, asOf: r.status_as_of, tier: r.status_source_tier as CityTier };
}

// Which of an operator's rows in one metro speaks for it. Evidence first:
// a sourced status is never displaced by an unsourced one, however far
// along the unsourced one claims to be. Then confirmed evidence over
// reported, then the most advanced status, then the newest date, then the
// place name, so the choice never depends on the order rows came back in
// (Codex review, pull request 48).
function speaksBefore(a: CityRow, b: CityRow): boolean {
  const ea = evidence(a);
  const eb = evidence(b);
  const grade = (e: CityOperator["source"]) => (e === null ? 2 : CONFIRMED.has(e.tier) ? 0 : 1);
  if (grade(ea) !== grade(eb)) return grade(ea) < grade(eb);
  if (statusRank(a.status) !== statusRank(b.status)) return statusRank(a.status) < statusRank(b.status);
  const da = a.status_as_of ?? "";
  const db = b.status_as_of ?? "";
  if (da !== db) return da > db;
  return a.name.localeCompare(b.name) < 0;
}

export interface CityPage {
  slug: string;
  name: string;
  country: string;
  operators: CityOperator[];
  // Operators carrying public riders here, counting only statuses whose
  // evidence is the company's own statement or a regulator's record. This
  // is the only count the pages rank by.
  carrying: number;
  // Confirmed operators carrying public riders here with a human driver in
  // every car. Said separately and never part of `carrying`.
  humanDriven: number;
  // Operators whose status here, at any stage, rests on a press report or
  // a community tracker. Said separately, labeled, and never added into
  // `carrying` or into the count of confirmed earlier stages.
  reported: number;
  // Operators the site's own record lists here whose status has no source,
  // no date or no tier. Shown, marked, and never counted.
  unsourced: number;
}

// The short line beside a city on the index, under "Other cities on record".
// "Confirmed" there means the company or a regulator stands behind the
// status, whatever the status is. A city Waymo has only announced is
// confirmed in that sense and carries nobody, so the line says so: with
// fourteen announced cities added in lane 43b, "1 confirmed" alone read as
// a city in service.
export function restLabel(page: Pick<CityPage, "operators" | "unsourced" | "reported" | "carrying" | "humanDriven">): string {
  const confirmed = page.operators.length - page.unsourced - page.reported;
  const base = `${page.operators.length} on record, ${confirmed} confirmed`;
  return confirmed > 0 && page.carrying + page.humanDriven === 0 ? `${base}, none carrying riders yet` : base;
}

function slugify(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// A city is its metro area where one is recorded, otherwise its name, within
// a country. US cities keep a bare slug; others carry the country so two
// places with one name never share a page.
export function cityName(row: Pick<CityRow, "name" | "metro_area">): string {
  return (row.metro_area ?? "").trim() || row.name.trim();
}

export function citySlug(name: string, country: string): string {
  const c = (country ?? "").trim().toUpperCase();
  return c === "" || c === "US" ? slugify(name) : `${slugify(name)}-${slugify(c)}`;
}

// Waymo's rows predate the program column; its program is waymo-one.
function profileHref(row: CityRow): string | null {
  const slug = row.program?.slug ?? (row.company.slug === "waymo" ? "waymo-one" : null);
  return slug && isRankedSlug(slug) ? `/operators/${slug}` : null;
}

const statusRank = (s: string) => {
  const i = (CITY_STATUS_ORDER as readonly string[]).indexOf(s);
  return i < 0 ? CITY_STATUS_ORDER.length : i;
};

export function buildCityPages(rows: readonly CityRow[]): CityPage[] {
  const byKey = new Map<string, { name: string; country: string; rows: CityRow[] }>();
  for (const r of rows) {
    const name = cityName(r);
    const country = (r.country ?? "").trim().toUpperCase() || "US";
    const key = `${country}|${name.toLowerCase()}`;
    const g = byKey.get(key) ?? { name, country, rows: [] };
    g.rows.push(r);
    byKey.set(key, g);
  }
  return [...byKey.values()].map((g) => {
    // One line per operator: if it has several rows in the metro (two
    // suburbs), one speaks for it (speaksBefore).
    //
    // A row made in the admin has no program; a seeded row for the same
    // company has one. They are the same operator. Where a company's rows
    // in this metro name exactly one program, its program-less rows take
    // it, so the operator is one line and is counted once (Codex review,
    // pull request 48). Where they name several, a program-less row cannot
    // be assigned and stays under the company.
    const programsOf = new Map<string, Map<string, NonNullable<CityRow["program"]>>>();
    for (const r of g.rows) {
      if (!r.program) continue;
      const m = programsOf.get(r.company.slug) ?? new Map();
      m.set(r.program.slug, r.program);
      programsOf.set(r.company.slug, m);
    }
    const rowsHere = g.rows.map((r) => {
      const known = programsOf.get(r.company.slug);
      return !r.program && known && known.size === 1 ? { ...r, program: [...known.values()][0] } : r;
    });
    const byOperator = new Map<string, CityRow>();
    for (const r of rowsHere) {
      const op = r.program?.slug ?? r.company.slug;
      const held = byOperator.get(op);
      if (!held || speaksBefore(r, held)) byOperator.set(op, r);
    }
    const operators: CityOperator[] = [...byOperator.values()]
      .sort(
        (a, b) =>
          statusRank(a.status) - statusRank(b.status) ||
          (a.launch_date ?? "9999").localeCompare(b.launch_date ?? "9999") ||
          a.company.display_name.localeCompare(b.company.display_name),
      )
      .map((r) => ({
        name: r.program?.display_name ?? r.company.display_name,
        href: profileHref(r),
        recordedAs: r.name.trim().toLowerCase() === g.name.toLowerCase() ? null : r.name.trim(),
        status: r.status,
        statusLabel: CITY_STATUS_LABEL[r.status]?.label ?? r.status,
        statusExplain: CITY_STATUS_LABEL[r.status]?.explain ?? null,
        humanDriver: r.human_driver === true,
        launch_date: r.launch_date,
        public_access_date: r.public_access_date,
        // Service area is not carried: the table has a figure for some
        // cities but no source or date for it, so it is not shown (Codex
        // review, pull request 48).
        source: evidence(r),
      }));
    return {
      slug: citySlug(g.name, g.country),
      name: g.name,
      country: g.country,
      operators,
      carrying: operators.filter((o) => o.source && CONFIRMED.has(o.source.tier) && CARRYING.has(o.status) && !o.humanDriver).length,
      humanDriven: operators.filter((o) => o.source && CONFIRMED.has(o.source.tier) && CARRYING.has(o.status) && o.humanDriver).length,
      reported: operators.filter((o) => o.source && !CONFIRMED.has(o.source.tier)).length,
      unsourced: operators.filter((o) => !o.source).length,
    };
  });
}

// Most operators carrying public riders on a sourced status first, then
// most operators on record at any stage, then by name so the order never
// depends on how rows came back.
export function rankCities(pages: readonly CityPage[]): CityPage[] {
  return [...pages].sort(
    (a, b) => b.carrying - a.carrying || b.operators.length - a.operators.length || a.name.localeCompare(b.name) || a.country.localeCompare(b.country),
  );
}

export function splitTopCities(pages: readonly CityPage[], count = CITY_PAGE_COUNT): { top: CityPage[]; rest: CityPage[] } {
  const ranked = rankCities(pages);
  return { top: ranked.slice(0, count), rest: ranked.slice(count) };
}

const plural = (n: number, one: string, many: string) => `${n === 1 ? "One" : NUMBER_WORD[n] ?? String(n)} ${n === 1 ? one : many}`;
const NUMBER_WORD: Record<number, string> = { 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six", 7: "Seven", 8: "Eight", 9: "Nine" };

// Derived from the rows, never written by hand. Only sourced, dated
// statuses are counted as fact. What the site has on record without a
// source is said separately and called that, so "none sourced yet" is never
// read as "no service".
export function citySummary(page: CityPage): string {
  if (page.operators.length === 0) return `No operator is on record in ${page.name}.`;
  const sourced = page.operators.length - page.unsourced;
  // Confirmed by the company or a regulator, and not yet carrying riders.
  const earlier = sourced - page.reported - page.carrying - page.humanDriven;
  let lead: string;
  if (sourced === 0) lead = `No status in ${page.name} has a source on file yet, so no count is given.`;
  else if (page.carrying === 0) {
    // "Driverless" is said only when a human-driven service is confirmed
    // here, so the sentence after it does not contradict this one.
    lead = page.humanDriven > 0
      ? `No company or regulator source shows an operator carrying public riders without a human driver in ${page.name} yet.`
      : `No company or regulator source shows an operator carrying public riders in ${page.name} yet.`;
    if (earlier > 0) lead += ` ${plural(earlier, "operator is", "operators are")} at an earlier stage.`;
  } else {
    lead = `${plural(page.carrying, "operator carries", "operators carry")} public riders in ${page.name}.`;
    if (earlier > 0) lead += ` ${plural(earlier, "more is", "more are")} at an earlier stage.`;
  }
  if (page.humanDriven > 0) lead += ` ${plural(page.humanDriven, "operator carries", "operators carry")} riders with a human driver in every car, and ${page.humanDriven === 1 ? "is" : "are"} not counted as driverless.`;
  if (page.reported > 0) lead += ` ${plural(page.reported, "operator is", "operators are")} on record from a press report or a community tracker, not confirmed by the company or a regulator.`;
  if (page.unsourced === 0) return lead;
  return `${lead} The site's own record lists ${page.unsourced === page.operators.length ? "" : "a further "}${plural(page.unsourced, "operator", "operators").toLowerCase()} here without a source.`;
}

export function sourceLine(op: Pick<CityOperator, "source">): string {
  return op.source ? `${op.source.publisher}, as of ${op.source.asOf} (${CITY_TIER_LABEL[op.source.tier]})` : "source not on file";
}

// How many of a page's statuses have no source. Caught by looking at a
// rendered page: the first wording said the opposite of what it meant.
export function unsourcedLine(unsourced: number, total: number): string {
  if (unsourced <= 0) return "";
  if (unsourced === total) return total === 1 ? "The status on this page has no source on file yet." : "No status on this page has a source on file yet.";
  return `${unsourced} of ${total} statuses on this page ${unsourced === 1 ? "has" : "have"} no source on file yet.`;
}

// --- database side ----------------------------------------------------------

export async function getCityPages(): Promise<CityPage[]> {
  const supabase = createSupabasePublicClient();
  const { data, error } = await supabase
    .from("cities")
    .select(
      "name, metro_area, country, status, launch_date, public_access_date, service_area_sq_mi, status_as_of, status_source_tier, human_driver, company:companies!inner(slug, display_name), program:operator_programs(slug, display_name), status_source:sources(url, publisher, title)",
    );
  // A failed read must not render as "no cities".
  if (error) throw new Error(`city pages: cities read failed: ${error.message}`);
  return buildCityPages((data ?? []) as unknown as CityRow[]);
}

// Counted from the pages, never typed: the sentence said "most statuses are
// not sourced yet" long after most were (seen live, 2026-12-26).
export function unsourcedNote(unsourced: number): string {
  if (unsourced <= 0) return "";
  return unsourced === 1 ? ", and one status on file has no source yet" : `, and ${unsourced} statuses on file have no source yet`;
}

