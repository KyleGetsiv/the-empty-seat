// lib/deep-dives.ts
// The per-operator deep dives. Spec: plans/lane-34-deep-dives.md.
// Waymo's page (/waymo) predates this file and is built from its own
// sections; Tesla's and Zoox's are built from the operator profile's data.

import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { CpucComparisonSeries } from "@/lib/landscape-types";
import type { DraftKey } from "@/lib/copy-drafts";
import { MEASURES, isDisclosed, type Measure, type ScoreboardCell, type SourceTier } from "@/lib/scoreboard";

export interface DeepDive {
  key: "waymo" | "tesla" | "zoox";
  href: string;
  // The ranked program the page is about.
  program: "waymo-one" | "tesla-robotaxi" | "zoox";
  // The slug of the company its milestones belong to.
  company: string;
  name: string;
  // The line under the name on the deep dive: whose subsidiary it is, in the
  // owner's words (2026-12-30). Null where the operator is the company.
  under: string | null;
  // One line for the index page. States nothing a page below does not show.
  blurb: string;
}

export const DEEP_DIVES: readonly DeepDive[] = [
  {
    key: "waymo",
    href: "/waymo",
    program: "waymo-one",
    company: "waymo",
    name: "Waymo",
    under: "Subsidiary of Alphabet",
    blurb: "The operator that discloses the most: weekly rides over time, every city, and quarterly trip filings in California.",
  },
  {
    key: "tesla",
    href: "/tesla",
    program: "tesla-robotaxi",
    company: "tesla",
    name: "Tesla Robotaxi",
    under: null,
    blurb: "The hardest operator to measure: what Tesla has said, what the press has counted, and what no one has filed.",
  },
  {
    key: "zoox",
    href: "/zoox",
    program: "zoox",
    company: "zoox",
    name: "Zoox",
    under: "Subsidiary of Amazon",
    blurb: "A purpose-built robotaxi, early and small, and measured by a regulator before it is measured by its owner.",
  },
];

// Where a milestone's own page sends the reader back to.
export function deepDiveForCompany(companySlug: string | null | undefined): DeepDive | null {
  return DEEP_DIVES.find((d) => d.company === companySlug) ?? null;
}

export function deepDiveForProgram(program: string): DeepDive | null {
  return DEEP_DIVES.find((d) => d.program === program) ?? null;
}

// The two narrative drafts a profile-built deep dive uses.
export const DEEP_DIVE_COPY: Record<"tesla" | "zoox", { intro: DraftKey; gaps: DraftKey }> = {
  tesla: { intro: "deepdive_tesla_intro", gaps: "deepdive_tesla_gaps" },
  zoox: { intro: "deepdive_zoox_intro", gaps: "deepdive_zoox_gaps" },
};

export interface DeepDiveMilestone {
  id: string;
  event_date: string;
  headline: string;
  body: string | null;
  tags: string[] | null;
  kyle_annotation: string | null;
  // Who published the source the milestone cites, shown on its card.
  source_publisher?: string | null;
}

// A company's published milestones, newest first. Milestones belong to a
// company; a read without the company shows one operator's history under
// another's name.
export async function getMilestonesForCompany(companyId: string | undefined): Promise<DeepDiveMilestone[]> {
  if (!companyId) return [];
  const supabase = createSupabasePublicClient();
  const res = await supabase
    .from("milestones")
    .select("id, event_date, headline, body, tags, kyle_annotation, source:sources(publisher)")
    .eq("company_id", companyId)
    .eq("is_published", true)
    .order("event_date", { ascending: false });
  if (res.error) throw new Error(`deep dive: milestones read failed: ${res.error.message}`);
  return (res.data ?? []).map(({ source, ...m }) => ({ ...m, source_publisher: (source as unknown as { publisher: string } | null)?.publisher ?? null }));
}

export interface RegulatorQuarter {
  quarter: string;
  trips: number;
  miles: number | null;
  // The filing the quarter was read from. Every row shown has one.
  sourceUrl: string;
}

export interface RegulatorQuarters {
  rows: RegulatorQuarter[];
  // Quarters on file with no source link. They are counted, not shown: a
  // figure without its filing is not published (AGENTS.md).
  withheld: number;
}

// One program's quarters from the CPUC series the landscape page already
// reads (lib/landscape.ts), oldest first. Nothing from another program, and
// nothing without the link to its filing.
export function quarterRowsFor(series: readonly CpucComparisonSeries[], key: string): RegulatorQuarters {
  const own = series.find((s) => s.key === key);
  if (!own) return { rows: [], withheld: 0 };
  const sorted = [...own.points].sort((a, b) => a.period_start.localeCompare(b.period_start));
  const rows = sorted
    .filter((p) => /^https?:\/\/\S+$/i.test((p.source_url ?? "").trim()))
    .map((p) => ({ quarter: p.quarter, trips: p.trips, miles: p.vmt, sourceUrl: p.source_url!.trim() }));
  return { rows, withheld: sorted.length - rows.length };
}

// --- The facts a deep dive states in prose, from the rows -------------------
// Counts, dates and statuses are never typed into the narrative. They are
// written from the same rows the page shows, so correcting a row corrects
// the sentence (AGENTS.md, derived copy).

export interface FactCity {
  name: string;
  status: string;
  launch_date: string | null;
  human_driver?: boolean | null;
  status_as_of?: string | null;
  status_source_tier?: string | null;
  status_source_url?: string | null;
}

// A city record the opening sentences were counted from, shown under them
// with its date, its tier and a link to its source.
export interface CountedCity {
  name: string;
  status: string;
  asOf: string;
  tier: SourceTier;
  sourceUrl: string;
}

const CITY_TIERS: readonly SourceTier[] = ["company_disclosed", "regulatory", "press_reported", "community_tracked"];

// A city record may be counted in a sentence only with a source link, a
// date and a known tier, the rule lib/testing-cities.ts applies to the
// scoreboard's "testing in N more".
export function hasStatusSource(c: FactCity): boolean {
  return countable(c) !== null;
}

function countable(c: FactCity): CountedCity | null {
  const tier = CITY_TIERS.find((t) => t === c.status_source_tier);
  const url = c.status_source_url?.trim() ?? "";
  if (!tier || !/^https:\/\/\S+$/.test(url) || !/^\d{4}-\d{2}-\d{2}/.test(c.status_as_of ?? "")) return null;
  return { name: c.name, status: c.status, asOf: (c.status_as_of as string).slice(0, 10), tier, sourceUrl: url };
}

const MEASURE_WORDS: Record<Measure, string> = {
  fleet_size: "fleet size",
  cities_live: "cities live",
  driverless_miles: "cumulative miles",
  paid_rides: "paid rides",
};

const TIER_PHRASE: Record<SourceTier, string> = {
  company_disclosed: "the company's own",
  regulatory: "a regulator's",
  press_reported: "a press report",
  community_tracked: "a community estimate",
};

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const count = (n: number) => NUMBER_WORDS[n] ?? String(n);
const cities = (n: number) => `${count(n)} ${n === 1 ? "city" : "cities"}`;
const list = (parts: string[]) => (parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`);

// A press or community count of "cities live" can sit on one screen with
// city records that say something else (Zoox, 2026-12-29: the cell read 3,
// the records one, and the cited article gives no count). Where they
// differ, the cell carries the records' own count beside it (lane 62).
// Never under a figure the company or a regulator stated: that is the
// operator's own claim and is shown as stated. Never when an open city's
// record has no source, since the records' count would then be partial.
export function cityRecordsNote(cell: ScoreboardCell, cityRows: readonly FactCity[]): string | null {
  if (cell.value === null || isDisclosed(cell)) return null;
  if (!cityRows.some((c) => countable(c) !== null)) return null;
  if (cityRows.some((c) => c.status === "public" && countable(c) === null)) return null;
  const open = cityRows.filter((c) => c.status === "public").length;
  if (open === cell.value) return null;
  return open === 0 ? "This page's city records show no city open to the public." : `This page's city records show ${cities(open)} open to the public.`;
}

function monthYear(iso: string): string {
  return new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export interface DeepDiveFacts {
  // Sentences for the opening paragraph. Empty when there is nothing on file.
  lead: string[];
  // One line per measure the company or a regulator has not disclosed.
  gaps: { measure: Measure; text: string }[];
  // The city records behind the city sentences, in the order counted.
  counted: CountedCity[];
  // City records left out of those sentences for want of a source, a date or a tier.
  uncounted: number;
}

export function deepDiveFacts(name: string, cityRows: readonly FactCity[], cells: Record<Measure, ScoreboardCell>): DeepDiveFacts {
  const lead: string[] = [];
  // Only sourced, dated, tiered records are counted or named.
  const sourced = cityRows.filter((c) => countable(c) !== null);
  const dated = sourced.filter((c) => c.launch_date).sort((a, b) => (a.launch_date as string).localeCompare(b.launch_date as string));
  // "First" is a claim about every record. It is made only when no record
  // left out for want of a source is dated earlier, or not dated at all.
  const earliest = dated[0]?.launch_date as string | undefined;
  const leftOut = cityRows.filter((c) => countable(c) === null && c.status !== "announced");
  const firstIsSafe = earliest !== undefined && leftOut.every((c) => c.launch_date != null && c.launch_date > earliest);
  if (firstIsSafe) lead.push(`${name} first carried riders in ${dated[0].name} in ${monthYear(earliest as string)}.`);

  const by = (status: string) => sourced.filter((c) => c.status === status);
  const open = by("public");
  const driven = open.filter((c) => c.human_driver === true);
  const parts: string[] = [];
  if (open.length > 0) {
    const aside = driven.length === 0 ? "" : driven.length === open.length ? ", with a human driving every car" : ` (in ${list(driven.map((c) => c.name))} a human drives every car)`;
    parts.push(`is open to the public in ${cities(open.length)}${aside}`);
  }
  if (by("waitlist").length > 0) parts.push(`runs a waitlist in ${cities(by("waitlist").length)}`);
  if (by("employee").length > 0) parts.push(`carries only employees in ${cities(by("employee").length)}`);
  if (parts.length > 0) lead.push(`By the city records on this page, it ${list(parts)}.`);
  const counted = parts.length > 0 ? [...open, ...by("waitlist"), ...by("employee")].map((c) => countable(c) as CountedCity) : [];
  const uncounted = cityRows.filter((c) => ["public", "waitlist", "employee"].includes(c.status) && countable(c) === null).length;
  if (uncounted > 0) lead.push(`${count(uncounted).charAt(0).toUpperCase()}${count(uncounted).slice(1)} more city ${uncounted === 1 ? "record has" : "records have"} no source on file and ${uncounted === 1 ? "is" : "are"} not counted here.`);

  const disclosed = MEASURES.filter((m) => isDisclosed(cells[m]));
  const shownOnly = MEASURES.filter((m) => cells[m].value !== null && !isDisclosed(cells[m]));
  if (disclosed.length === 0) {
    lead.push(
      shownOnly.length > 0
        ? `None of the four scoreboard measures has been disclosed by the company or a regulator; the figures shown come from elsewhere and are labeled.`
        : `None of the four scoreboard measures has been disclosed.`,
    );
  } else {
    lead.push(`Of the four scoreboard measures, the company or a regulator has disclosed ${count(disclosed.length)}: ${list(disclosed.map((m) => MEASURE_WORDS[m]))}.`);
  }

  const gaps = MEASURES.filter((m) => !isDisclosed(cells[m])).map((m) => {
    const cell = cells[m];
    const label = MEASURE_WORDS[m].charAt(0).toUpperCase() + MEASURE_WORDS[m].slice(1);
    const text =
      cell.value !== null && cell.tier
        ? `**${label}.** No figure from the company or a regulator. The one shown is ${TIER_PHRASE[cell.tier]}.`
        : `**${label}.** Not disclosed.`;
    return { measure: m, text };
  });
  return { lead, gaps, counted, uncounted };
}
