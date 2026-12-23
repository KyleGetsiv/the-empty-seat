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
  company: { slug: string; display_name: string };
  program: { slug: string; display_name: string } | null;
  status_source: { url: string; publisher: string; title: string } | null;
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
  launch_date: string | null;
  public_access_date: string | null;
  // A source counts only with a date: both, or the status is unsourced.
  source: { url: string; publisher: string; asOf: string } | null;
}

export interface CityPage {
  slug: string;
  name: string;
  country: string;
  operators: CityOperator[];
  // Operators carrying public riders here, counting only statuses that
  // have a source and a date. This is the only count the pages publish.
  carrying: number;
  // Operators the site's own record lists here whose status has no source
  // or no date. Shown, marked, and never added into `carrying`.
  unsourced: number;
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
    // suburbs), the most advanced status speaks for it.
    const byOperator = new Map<string, CityRow>();
    for (const r of g.rows) {
      const op = r.program?.slug ?? r.company.slug;
      const held = byOperator.get(op);
      if (!held || statusRank(r.status) < statusRank(held.status)) byOperator.set(op, r);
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
        launch_date: r.launch_date,
        public_access_date: r.public_access_date,
        // Service area is not carried: the table has a figure for some
        // cities but no source or date for it, so it is not shown (Codex
        // review, pull request 48).
        source:
          r.status_source && r.status_as_of
            ? { url: r.status_source.url, publisher: r.status_source.publisher, asOf: r.status_as_of }
            : null,
      }));
    return {
      slug: citySlug(g.name, g.country),
      name: g.name,
      country: g.country,
      operators,
      carrying: operators.filter((o) => o.source && CARRYING.has(o.status)).length,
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
  const earlier = sourced - page.carrying;
  let lead: string;
  if (sourced === 0) lead = `No status in ${page.name} has a source on file yet, so no count is given.`;
  else if (page.carrying === 0) lead = `No sourced status shows an operator carrying public riders in ${page.name} yet. ${plural(earlier, "operator is", "operators are")} at an earlier stage.`;
  else {
    lead = `${plural(page.carrying, "operator carries", "operators carry")} public riders in ${page.name}.`;
    if (earlier > 0) lead += ` ${plural(earlier, "more is", "more are")} at an earlier stage.`;
  }
  if (page.unsourced === 0) return lead;
  return `${lead} The site's own record lists ${page.unsourced === page.operators.length ? "" : "a further "}${plural(page.unsourced, "operator", "operators").toLowerCase()} here without a source.`;
}

export function sourceLine(op: Pick<CityOperator, "source">): string {
  return op.source ? `${op.source.publisher}, as of ${op.source.asOf}` : "source not on file";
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
      "name, metro_area, country, status, launch_date, public_access_date, service_area_sq_mi, status_as_of, company:companies!inner(slug, display_name), program:operator_programs(slug, display_name), status_source:sources(url, publisher, title)",
    );
  // A failed read must not render as "no cities".
  if (error) throw new Error(`city pages: cities read failed: ${error.message}`);
  return buildCityPages((data ?? []) as unknown as CityRow[]);
}
