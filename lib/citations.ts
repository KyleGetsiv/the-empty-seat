// lib/citations.ts
// Plain-text citations a reader can copy: one for a figure on an operator
// profile, one for an earnings document. Spec: plans/lane-38-data-download.md
// (part 38b). Pure, so the wording is tested without rendering a page.

import { figureBound } from "@/lib/figure-bound";
import type { Measure, ScoreboardCell, SourceTier } from "@/lib/scoreboard";

// The anchor each figure carries on /operators/[slug], so a citation can
// link to the figure and not just the page.
export const FIGURE_ANCHOR: Record<Measure, string> = {
  fleet_size: "fleet-size",
  cities_live: "cities-live",
  driverless_miles: "autonomous-miles",
  paid_rides: "paid-rides",
};

const MEASURE_WORDS: Record<Measure, string> = {
  fleet_size: "fleet size",
  cities_live: "cities open to public riders",
  driverless_miles: "autonomous miles, cumulative",
  paid_rides: "paid rides per week",
};

const STATED_BY: Record<SourceTier, string> = {
  company_disclosed: "stated by the company",
  regulatory: "from a regulator's filing",
  press_reported: "reported by press, not stated by the company",
  community_tracked: "community tracked, not stated by the company",
};

function longDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

// 7,000+ for a floor and ~2,000,000 for a rounding, as the scoreboard
// writes them.
function bounded(value: number, caveat: string | null | undefined): string {
  const n = value.toLocaleString("en-US");
  const bound = figureBound(caveat);
  return bound === "floor" ? `${n}+` : bound === "approximate" ? `~${n}` : n;
}

function join(origin: string, path: string): string {
  return `${origin.replace(/\/+$/, "")}${path}`;
}

export interface FigureCitationInput {
  operator: string;
  slug: string;
  measure: Measure;
  cell: ScoreboardCell;
  caveat?: string | null;
  // True when the date is the figure's own as-of date; false when it is the
  // day the figure was recorded here.
  datedAsOf: boolean;
  // What the figure covers when that is narrower than the measure ("US
  // only"), as the page shows it. A leading "Scope:" is dropped.
  scope?: string | null;
  // Anything else the page says beside the figure, such as how the program
  // is supervised.
  note?: string | null;
  origin: string;
}

// null when there is nothing to cite: an undisclosed or withheld figure, or
// one with no source. A figure is never cited without the link behind it.
export function figureCitation(input: FigureCitationInput): string | null {
  const { cell } = input;
  if (cell.value === null || !cell.sourceUrl || !cell.tier) return null;
  const date = cell.asOf ? `, ${input.datedAsOf ? "as of" : "recorded"} ${longDate(cell.asOf)}` : "";
  const scope = input.scope?.replace(/^Scope:\s*/i, "").trim();
  const permalink = join(input.origin, `/operators/${input.slug}#${FIGURE_ANCHOR[input.measure]}`);
  // A citation is read without the page around it, so it carries every
  // qualifier the page shows beside the figure: its scope, the reviewed
  // caveat in full, and any other note. Without them the copied sentence
  // would claim more than the page does (a US-only fleet as the whole
  // fleet; "rides" the source never called paid as paid rides).
  const notes = [input.caveat, input.note].map((n) => n?.trim()).filter((n): n is string => !!n).map(sentence);
  const qualified = notes.length > 0 ? ` Note: ${notes.join(" ")}` : "";
  return `${input.operator}, ${MEASURE_WORDS[input.measure]}: ${bounded(cell.value, input.caveat)} (${STATED_BY[cell.tier]}${date}${scope ? `; covers ${scope}` : ""}).${qualified} Source: ${cell.sourceUrl} Via The Empty Seat, ${permalink}`;
}

function sentence(text: string): string {
  return /[.!?]["')\]]?$/.test(text) ? text : `${text}.`;
}

export interface EventCitationInput {
  filer: string;
  typeLabel: string;
  fiscalPeriod: string;
  eventDate: string;
  sourceUrl: string | null;
  // Approved quotes on the page. Zero for a document that said nothing or
  // has nothing published.
  quotes: number;
  slug: string;
  origin: string;
}

export function eventCitation(input: EventCitationInput): string {
  const permalink = join(input.origin, `/earnings/${input.slug}`);
  const doc = `${input.filer}, ${input.typeLabel}, ${input.fiscalPeriod} (${longDate(input.eventDate)}).`;
  const source = input.sourceUrl ? ` ${input.sourceUrl}` : "";
  const via = input.quotes > 0 ? `Quotes checked word for word against the source by The Empty Seat, ${permalink}` : `Listed by The Empty Seat, ${permalink}`;
  return `${doc}${source} ${via}`;
}
