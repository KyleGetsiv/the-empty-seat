// lib/refresh/vehicles.ts
// The rules of the vehicles route (lane 66b, plans/lane-66-vehicles.md).
// Pure: no network, no database. scripts/update-vehicles.ts does the
// fetching and the writing and asks this file what is allowed.
//
// A file in data/vehicles/ lists vehicles and, under each, the numbered
// facts about it. Nothing is written on an entry's say-so:
//
//   - a vehicle's quote must be on its source page, word for word, and the
//     page must name the vehicle;
//   - a fact's quote must be on its source page, and the quote itself must
//     state the fact's number beside the thing counted ("13 cameras",
//     "four lidar sensors"). A number that is only somewhere in the quote
//     is not enough: "13 cameras, four lidar" does not make 13 lidars;
//   - a third party's estimate is marked as one and names who made it. A
//     company's or regulator's own figure is never an estimate;
//   - a list price is the maker's own posted sale price. It may be cited
//     from a press page that reports it, and it is never an estimate.

import { STATUS_TIERS } from "@/lib/refresh/city-status";

export const VEHICLE_STATUSES = ["in_service", "announced"] as const;

// The facts the site shows, in the order a card lists them. `near` is what
// the number must sit beside in the quote. A fact not listed here cannot be
// entered through the route, though the table would hold it.
export const VEHICLE_FACTS = {
  seats: { label: "Seats", near: "(?:seats?|seaters?|riders?|passengers?|people|persons?)", unit: "" },
  cameras: { label: "Cameras", near: "cameras?", unit: "" },
  lidars: { label: "Lidars", near: "lidars?", unit: "" },
  radars: { label: "Radars", near: "radars?", unit: "" },
  // Energy, not power: "133 kilowatt motor" is not a battery (Codex review, pull request 179).
  battery_kwh: { label: "Battery", near: "(?:kwh|kilowatt[\\s-]hours?)", unit: "kWh" },
  top_speed_mph: { label: "Top speed", near: "(?:mph|miles per hour|miles an hour)", unit: "mph" },
  cost_usd: { label: "Cost per vehicle", near: "", unit: "USD" },
  // The maker's own posted sale price (lane 72a). A price is not a cost: it
  // is what a buyer pays, and it is never an estimate.
  list_price_usd: { label: "List price", near: "", unit: "USD" },
} as const;

export type VehicleFact = keyof typeof VEHICLE_FACTS;
export const VEHICLE_FACT_ORDER = Object.keys(VEHICLE_FACTS) as VehicleFact[];

export interface SourceRef {
  url: string;
  publisher: string;
  title: string;
  published: string;
}

export interface FactEntry extends Partial<SourceRef> {
  fact: string;
  value: number;
  bound?: Bound;
  is_estimate?: boolean;
  stated_by: string;
  as_of: string;
  tier: string;
  quote: string;
  note?: string;
}

export interface VehicleEntry extends SourceRef {
  company: string;
  program: string;
  slug: string;
  name: string;
  also_called?: string[];
  status: string;
  maker?: string;
  base_vehicle?: string;
  driver_system?: string;
  summary?: string;
  image_path?: string;
  sort_order?: number;
  as_of: string;
  tier: string;
  quote: string;
  facts?: FactEntry[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (d: unknown): d is string => typeof d === "string" && ISO.test(d) && !Number.isNaN(Date.parse(d));
const text = (v: unknown, min: number, max: number) => typeof v === "string" && v.trim() === v && v.length >= min && v.length <= max;
const isHttps = (v: unknown) => typeof v === "string" && /^https:\/\/\S+$/.test(v);

function sourceProblems(s: Partial<SourceRef>, today: string, what: string): string[] {
  const p: string[] = [];
  if (!isHttps(s.url)) p.push(`${what}: url must be an https address`);
  if (!text(s.publisher, 2, 80)) p.push(`${what}: publisher is required`);
  if (!text(s.title, 5, 300)) p.push(`${what}: title is required`);
  if (!isDate(s.published)) p.push(`${what}: published must be YYYY-MM-DD`);
  else if (s.published > today) p.push(`${what}: published is in the future`);
  return p;
}

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];

// The ways a quote can write a whole number: digits, digits with commas, or
// a word up to twenty.
function numberForms(value: number): string[] {
  const forms = [String(value), value.toLocaleString("en-US")];
  if (Number.isInteger(value) && value >= 0 && value <= 20) forms.push(NUMBER_WORDS[value]);
  return [...new Set(forms)].map((f) => f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
}

// Words that make a number part of a larger or different number. Before the
// number: "twenty-four cameras" is not four. Between the number and the
// thing: "four of five cameras", "four to six", "four more", "4 million".
const NUMBERISH = new Set([...NUMBER_WORDS, "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety", "hundred", "thousand", "million", "billion", "dozen", "half"]);
const NOT_BETWEEN = new Set([...NUMBERISH, "of", "to", "or", "and", "in", "per", "than", "out", "more", "fewer", "less", "additional", "extra", "new", "other"]);

// Does the quote state this fact's number? For a count, the number must come
// just before the thing counted, with at most two words between ("four
// lidar sensors", "two-seat", "133 kilowatt-hour"), must be a whole number
// expression and not the tail of one ("twenty-four"), and the words between
// must not change what is counted. For a cost, the number must be written
// as dollars, whole, and not as a difference, a range or a multiple.
// (Compound number words: Codex review, pull request 179.)
// A number or number word, then "to", "and", "or" or a hyphen, at the end
// of the text before a match: the match is the far end of a range or pair
// ("between 4 and 6 cameras", "four to six", "4-6").
const PAIR_BEFORE = new RegExp(`(?:\\d|\\b(?:${[...NUMBERISH].join("|")}))\\s*(?:-|to|and|or)\\s*$`);

// Where in the quote the number is stated, or -1.
function statementAt(fact: string, value: number, q: string): number {
  const def = VEHICLE_FACTS[fact as VehicleFact];
  if (!def || !Number.isFinite(value)) return -1;
  const num = `(?:${numberForms(value).join("|")})`;
  if (isDollarFact(fact)) {
    for (const m of q.matchAll(new RegExp(`\\$\\s?${num}(?![\\d,.]*\\d)`, "g"))) {
      const before = q.slice(0, m.index);
      const after = q.slice(m.index + m[0].length);
      // Another currency's dollar ("c$", "hk$"); "us$" is this one.
      if (/[a-z]$/.test(before) && !/\bus$/.test(before)) continue;
      // The second figure of a pair or range: "$50,000-$75,000", "$50,000 and $75,000".
      if (/[-\d]\s?$/.test(before) || /\$[\d,.]+\s?(?:k|m|bn|thousand|million|billion)?\s*(?:-|to|and|or)\s*$/.test(before)) continue;
      // The first figure of one, a difference, or a multiple.
      if (/^\s*(?:-|to|and|or)\s*\$?\d/.test(after) || /^\s*(?:less|more|cheaper|lower|higher|hundred|thousand|million|billion|k|m|bn)\b/.test(after)) continue;
      // A price per month or per ride is not the cost of a vehicle.
      if (/^\s*(?:(?:per|a|an|each|every)\s+(?:month|year|week|day|ride|mile|trip|hour)|monthly|annually|yearly)\b/.test(after)) continue;
      return m.index;
    }
    return -1;
  }
  const re = new RegExp(`(?<![\\d,.$a-z])(${num})(?![\\d,]*\\d)[\\s-]+((?:[a-z-]+[\\s-]+){0,2}?)${def.near}\\b`, "g");
  for (const m of q.matchAll(re)) {
    const before = q.slice(0, m.index);
    const wordBefore = before.match(/([a-z]+)[\s-]+$/)?.[1];
    if (wordBefore && NUMBERISH.has(wordBefore)) continue;
    if (PAIR_BEFORE.test(before)) continue;
    if (m[2].split(/[\s-]+/).filter(Boolean).some((w) => NOT_BETWEEN.has(w))) continue;
    return m.index;
  }
  return -1;
}

const tidy = (quote: string) => quote.replace(/[\u2010-\u2015]/g, "-").replace(/\s+/g, " ").toLowerCase();

export function factStatesValue(fact: string, value: number, quote: string): boolean {
  return statementAt(fact, value, tidy(quote)) >= 0;
}

// What the words just before the number say about it: "up to 75" is a
// ceiling, "at least 300" a floor, "about $125,000" approximate. Null when
// the quote does not state the number at all.
const BOUND_PHRASES: Record<Exclude<Bound, "exact">, string[]> = {
  at_most: ["up to", "at most", "no more than", "not more than", "no greater than", "as many as", "as much as", "under", "below", "less than", "fewer than", "a maximum of", "maximum of"],
  at_least: ["at least", "no fewer than", "not fewer than", "no less than", "not less than", "more than", "greater than", "over", "upward of", "upwards of", "a minimum of", "minimum of", "above"],
  approximate: ["about", "around", "roughly", "approximately", "approx", "approx.", "nearly", "almost", "some", "an estimated", "estimated", "close to", "circa", "~"],
};
// Longest phrase first, so "no fewer than" is read whole and not as its
// tail "fewer than", which means the opposite (Codex review, pull request 179).
const BOUND_ORDER: [string, Bound][] = (Object.entries(BOUND_PHRASES) as [Bound, string[]][])
  .flatMap(([bound, phrases]) => phrases.map((ph): [string, Bound] => [ph, bound]))
  .sort((x, y) => y[0].length - x[0].length);

export type Bound = "exact" | "at_least" | "at_most" | "approximate";

export function statedBound(fact: string, value: number, quote: string): Bound | null {
  const q = tidy(quote);
  const at = statementAt(fact, value, q);
  if (at < 0) return null;
  const before = ` ${q.slice(0, at).replace(/~\s*$/, " ~").trimEnd()}`;
  return BOUND_ORDER.find(([ph]) => before.endsWith(ph === "~" ? "~" : ` ${ph}`))?.[1] ?? "exact";
}

export function factProblems(f: FactEntry, vehicle: VehicleEntry, today: string): string[] {
  const p: string[] = [];
  const what = `${vehicle.slug} ${f.fact}`;
  if (!(f.fact in VEHICLE_FACTS)) return [`${what}: not a fact this route enters (${VEHICLE_FACT_ORDER.join(", ")})`];
  if (typeof f.value !== "number" || !Number.isFinite(f.value) || f.value < 0) p.push(`${what}: value must be a number, zero or more`);
  if (f.bound !== undefined && !["exact", "at_least", "at_most", "approximate"].includes(f.bound)) p.push(`${what}: unknown bound`);
  if (!text(f.stated_by, 2, 160)) p.push(`${what}: stated_by must name who stated or estimated it`);
  if (!isDate(f.as_of)) p.push(`${what}: as_of must be YYYY-MM-DD`);
  else if (f.as_of > today) p.push(`${what}: as_of is in the future`);
  if (!(STATUS_TIERS as readonly string[]).includes(f.tier)) p.push(`${what}: unknown tier`);
  if (f.is_estimate && (f.tier === "company_disclosed" || f.tier === "regulatory")) p.push(`${what}: a company's or regulator's own figure is not an estimate`);
  if (fact_is_cost(f.fact) && !f.is_estimate && f.tier !== "company_disclosed" && f.tier !== "regulatory") p.push(`${what}: a cost the company did not state must be marked is_estimate`);
  if (f.fact === "list_price_usd" && f.is_estimate) p.push(`${what}: a list price is the maker's own posted price, not an estimate`);
  if (f.fact === "list_price_usd" && (f.bound ?? "exact") !== "exact") p.push(`${what}: a list price is entered as the posted figure, with no bound`);
  if (typeof f.quote !== "string" || f.quote.trim().length < 10 || f.quote.length > 1000) p.push(`${what}: quote is missing or too short`);
  else if (typeof f.value === "number") {
    const stated = statedBound(f.fact, f.value, f.quote);
    const given = f.bound ?? "exact";
    if (stated === null) p.push(`${what}: the quote does not state ${f.value} beside what is counted`);
    // The entry's bound is the quote's. One allowance: a third party's
    // estimate stated flatly may be entered as approximate.
    else if (stated !== given && !(stated === "exact" && given === "approximate" && f.is_estimate)) p.push(`${what}: the quote states it as ${stated}, the entry as ${given}`);
  }
  if (f.note !== undefined && (!text(f.note, 5, 600) || f.note.includes("\u2014"))) p.push(`${what}: note must be 5 to 600 characters with no em dash`);
  // A fact cites its own page, or none and takes the vehicle's. Never half.
  const own = [f.url, f.publisher, f.title, f.published].filter((v) => v !== undefined).length;
  if (own !== 0 && own !== 4) p.push(`${what}: give url, publisher, title and published together, or none to use the vehicle's source`);
  else if (own === 4) p.push(...sourceProblems(f, today, what));
  return p;
}

const fact_is_cost = (fact: string) => fact === "cost_usd";
// Facts written as dollars: the quote must give the figure as dollars, whole,
// and not as a difference, a range, a multiple or a price per period.
function isDollarFact(fact: string): boolean {
  return fact === "cost_usd" || fact === "list_price_usd";
}

export function vehicleProblems(e: VehicleEntry, today: string): string[] {
  const p: string[] = [];
  const what = typeof e.slug === "string" ? e.slug : "entry";
  if (!text(e.company, 2, 40) || !/^[a-z][a-z0-9-]*$/.test(e.company)) p.push(`${what}: company must be the company's slug`);
  if (!text(e.program, 2, 40) || !/^[a-z][a-z0-9-]*$/.test(e.program)) p.push(`${what}: program must be the program's slug`);
  if (typeof e.slug !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.slug) || e.slug.length > 60) p.push(`${what}: slug must be lower case words joined by hyphens`);
  if (!text(e.name, 2, 80)) p.push(`${what}: name is required`);
  if (e.also_called !== undefined && (!Array.isArray(e.also_called) || e.also_called.length === 0 || e.also_called.length > 4 || e.also_called.some((n) => !text(n, 4, 80) || !/[a-z0-9]{2,}/i.test(n)))) p.push(`${what}: also_called must be one to four names, each 4 to 80 characters`);
  if (!(VEHICLE_STATUSES as readonly string[]).includes(e.status)) p.push(`${what}: status must be in_service or announced`);
  for (const k of ["maker", "base_vehicle", "driver_system"] as const) if (e[k] !== undefined && !text(e[k], 2, 120)) p.push(`${what}: ${k} must be 2 to 120 characters`);
  if (e.summary !== undefined && (!text(e.summary, 20, 600) || e.summary.includes("\u2014"))) p.push(`${what}: summary must be 20 to 600 characters with no em dash`);
  if (e.image_path !== undefined && !/^\/vehicles\/[a-z0-9-]+\.(png|webp|jpg)$/.test(e.image_path)) p.push(`${what}: image_path must be a file under /vehicles/`);
  if (e.sort_order !== undefined && !Number.isInteger(e.sort_order)) p.push(`${what}: sort_order must be a whole number`);
  p.push(...sourceProblems(e, today, what));
  if (!isDate(e.as_of)) p.push(`${what}: as_of must be YYYY-MM-DD`);
  else if (e.as_of > today) p.push(`${what}: as_of is in the future`);
  if (!(STATUS_TIERS as readonly string[]).includes(e.tier)) p.push(`${what}: unknown tier`);
  if (typeof e.quote !== "string" || e.quote.trim().length < 10 || e.quote.length > 1000) p.push(`${what}: quote is missing or too short`);
  const facts = e.facts ?? [];
  if (!Array.isArray(facts)) return [...p, `${what}: facts must be a list`];
  const seen = new Set<string>();
  for (const f of facts) {
    if (seen.has(f.fact)) p.push(`${what} ${f.fact}: listed twice; a vehicle has one row per fact`);
    seen.add(f.fact);
    p.push(...factProblems(f, e, today));
  }
  return p;
}

// Where a fact's page is: its own, or the vehicle's.
export function factSource(f: FactEntry, vehicle: VehicleEntry): SourceRef {
  return f.url ? { url: f.url, publisher: f.publisher as string, title: f.title as string, published: f.published as string } : { url: vehicle.url, publisher: vehicle.publisher, title: vehicle.title, published: vehicle.published };
}

// Is the vehicle named on the page? Whole words, any case, hyphens and
// spaces alike ("I-PACE", "I Pace"). `also_called` holds other names the
// same vehicle goes by ("Zoox vehicle"). Every page an entry cites must
// name it, a fact's own page included: a count of cameras on a page about
// some other car is not this vehicle's (Codex review, pull request 179).
export function pageNamesVehicle(pageText: string, names: string | readonly string[]): boolean {
  const clean = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const page = ` ${clean(pageText)} `;
  return (typeof names === "string" ? [names] : names).some((n) => clean(n).length > 0 && page.includes(` ${clean(n)} `));
}

export const vehicleNames = (e: VehicleEntry): string[] => [e.name, ...(e.also_called ?? [])];

export interface VehicleTally {
  written: string[];
  already: string[];
  skipped: string[];
}

// A run fails when the file is empty, or anything in it was skipped: a
// vehicle or a fact that did not apply is a card that reads differently
// from what the owner was told.
export function vehicleRunFailed(t: VehicleTally, entries: number): string | null {
  if (entries === 0) return "the file has no entries";
  if (t.skipped.length > 0) return `${t.skipped.length} item(s) could not be applied`;
  return null;
}

// The words of a vehicle row, as the route writes them.
export function vehicleFields(e: VehicleEntry) {
  return {
    name: e.name,
    status: e.status,
    maker: e.maker ?? null,
    base_vehicle: e.base_vehicle ?? null,
    driver_system: e.driver_system ?? null,
    summary: e.summary ?? null,
    image_path: e.image_path ?? null,
    sort_order: e.sort_order ?? 0,
    as_of: e.as_of,
    source_tier: e.tier,
    is_published: true,
  };
}

export function factFields(f: FactEntry) {
  return {
    fact: f.fact,
    value: f.value,
    bound: f.bound ?? "exact",
    is_estimate: f.is_estimate === true,
    stated_by: f.stated_by,
    as_of: f.as_of,
    source_tier: f.tier,
    quote_text: f.quote,
    note: f.note ?? null,
  };
}
