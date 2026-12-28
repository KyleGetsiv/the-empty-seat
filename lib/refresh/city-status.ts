// lib/refresh/city-status.ts
// Lane 12 (plans/lane-12-city-status-sources.md): give a city's status its
// evidence. Pure rules; the script does the fetching and writing.
//
// A row in the file says: this operator's status in this city is X as of
// this date, here is the page, and here is a sentence on that page that
// says so. The script confirms the sentence is on the page before anything
// is written.

import { CITY_STATUS_ORDER } from "@/lib/operators";
import { passagesFromHtml } from "@/lib/extraction/text";

export const STATUS_TIERS = ["company_disclosed", "regulatory", "press_reported", "community_tracked"] as const;

export interface CityStatusEntry {
  // companies.slug and cities.name: the row is found, never created.
  company: string;
  city: string;
  status: string;
  // True only when this entry means to change the status on file. Without
  // it, a status that differs from the one on file is a problem to report,
  // not a change to make.
  changes_status?: boolean;
  // Set with a change to 'public': the day anyone could ride.
  public_access_date?: string;
  status_as_of: string;
  tier: string;
  url: string;
  publisher: string;
  title: string;
  published: string;
  quote: string;
  // When the quote introduces a list ("Anyone can ride in the following
  // cities:") and the city is an item of it, the item exactly as the page
  // writes it ("Metro Phoenix"). The script then requires that item in the
  // list that follows the quote. Without this, a sentence that introduces
  // a list would pass for a city that is not on it.
  list_item?: string;
  // What the quote calls the city, when that is not the name on file
  // ("the Bay Area" for a row named "San Francisco Bay Area"). Stated in
  // the file, so the owner sees the equivalence being claimed.
  named_as?: string;
  note?: string;
  // Lane 17. True when the page says a human drives, or sits in the
  // driver's seat of, every car of this service in this city. The quote
  // must say so. The row is then marked, shown with "Human driver on
  // board", and not counted as a driverless city. Only ever sets the mark;
  // an entry never clears it.
  human_driver?: boolean;
  // Lane 17 (owner's yes, 2026-12-24). When no row exists for this operator
  // and city, a confirmed entry may create one. `metro_like` names a city
  // already on file, for any operator, whose metro area and country the new
  // row takes, so the new row lands on the right city page. Without
  // `create`, a missing row is still only reported.
  //
  // Lane 43b (owner's request, 2026-12-28): a city in a metro area no
  // operator is on file for yet has no row to copy from. `place` states the
  // metro area, the country and the city's coordinates instead. The
  // coordinates are a point for the map, not a claim about a service area.
  // Exactly one of `metro_like` and `place` is given.
  create?: { metro_like?: string; place?: CityPlace; launch_date?: string };
}

export interface CityPlace {
  metro_area: string;
  // Two capital letters, as the rows on file have it: US, GB, JP.
  country: string;
  latitude: number;
  longitude: number;
}

export function placeProblems(p: unknown): string[] {
  const out: string[] = [];
  const o = (p ?? {}) as Record<string, unknown>;
  if (typeof p !== "object" || p === null) return ["create.place is not an object"];
  if (typeof o.metro_area !== "string" || o.metro_area.trim().length < 3) out.push("create.place.metro_area is missing or too short");
  if (typeof o.country !== "string" || !/^[A-Z]{2}$/.test(o.country)) out.push("create.place.country must be two capital letters");
  const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
  if (!num(o.latitude, -90, 90)) out.push("create.place.latitude must be a number from -90 to 90");
  if (!num(o.longitude, -180, 180)) out.push("create.place.longitude must be a number from -180 to 180");
  // (0, 0) is in the Gulf of Guinea: a missing value, not a city.
  if (o.latitude === 0 && o.longitude === 0) out.push("create.place is at latitude 0, longitude 0");
  return out;
}

// Does the quote say a human is driving or in the driver's seat?
const HUMAN_AT_THE_WHEEL = /\b(?:human|safety)\s+(?:driver|operator)s?\b|\bbehind the wheel\b|\bin the driver(?:'|\u2019)s seat\b|\bhuman\b[^.]{0,40}\bdriver(?:'|\u2019)s seat\b/i;
// A negation anywhere in the forty characters before the driver, the wheel
// or the seat turns the quote into its opposite ("no human behind the
// wheel", "nobody in the driver's seat"), and the mark is refused (Codex
// review, pull request 85).
const NEGATED = /(?:\b(?:no|without|not|never|nobody|none|empty|removed?|removes|removing|dropp(?:ed|ing)|drops?)\b|n(?:'|\u2019)t\b)[^.;]{0,40}?(?:\b(?:driver|operator|monitor)s?\b|\bbehind the wheel\b|\bdriver(?:'|\u2019)s seat\b|\bone\b)/i;
export function saysHumanDrives(quote: string): boolean {
  return HUMAN_AT_THE_WHEEL.test(quote) && !NEGATED.test(quote);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const QUOTE_MIN = 20;
export const QUOTE_MIN_WITH_LIST = 6;

function isDate(s: unknown): s is string {
  return typeof s === "string" && ISO_DATE.test(s) && !Number.isNaN(new Date(`${s}T00:00:00Z`).getTime());
}

// What is wrong with an entry as written, before any page is fetched.
export function entryProblems(e: CityStatusEntry, today: string): string[] {
  const problems: string[] = [];
  for (const k of ["company", "city", "publisher", "title"] as const) {
    if (typeof e[k] !== "string" || e[k].trim() === "") problems.push(`${k} is missing`);
  }
  if (!(CITY_STATUS_ORDER as readonly string[]).includes(e.status)) problems.push(`status "${e.status}" is not one the site uses`);
  if (!(STATUS_TIERS as readonly string[]).includes(e.tier)) problems.push(`tier "${e.tier}" is not one the site uses`);
  if (!isDate(e.status_as_of)) problems.push("status_as_of is not a date");
  else if (e.status_as_of > today) problems.push("status_as_of is in the future");
  if (!isDate(e.published)) problems.push("published is not a date");
  else if (isDate(e.status_as_of) && e.status_as_of < e.published && e.tier !== "regulatory") {
    // A page cannot be evidence for a date before it existed, except a
    // record that reports an earlier state.
    problems.push("status_as_of is before the page was published");
  }
  // A quote that stands alone must be long enough to be worth finding. A
  // quote that introduces a list can be the list's own heading ("Up Next"),
  // because the check that follows is stricter: the heading must be the
  // last text before a real HTML list, and the city must be a whole entry
  // of that list. Two words at least, so one common word cannot pass
  // (lane 43b).
  const quoteMin = typeof e.list_item === "string" ? QUOTE_MIN_WITH_LIST : QUOTE_MIN;
  if (typeof e.quote !== "string" || e.quote.trim().length < quoteMin || (typeof e.list_item === "string" && e.quote.trim().split(/\s+/).length < 2)) problems.push("quote is missing or too short to check");
  try {
    if (new URL(e.url).protocol !== "https:") problems.push("url is not https");
  } catch {
    problems.push("url is not a URL");
  }
  if (e.list_item !== undefined && (typeof e.list_item !== "string" || e.list_item.trim() === "" || e.list_item.length > LIST_ITEM_MAX)) {
    problems.push("list_item is empty or too long to be a list entry");
  }
  if (typeof e.list_item === "string" && typeof e.city === "string" && !itemNamesCity(e.list_item, e.city)) {
    problems.push(`list_item "${e.list_item}" does not name the city "${e.city}"`);
  }
  // The evidence must name the city: as the list item, or in the quote by
  // its whole name. One shared word is not enough ("San Diego" is not
  // evidence about San Antonio; Codex review, pull request 63). Where the
  // page calls the city something else, the entry says what in `named_as`,
  // and that must be in the quote.
  if (typeof e.quote === "string" && typeof e.city === "string" && e.list_item === undefined) {
    const name = e.named_as ?? e.city;
    if (e.named_as !== undefined && (typeof e.named_as !== "string" || e.named_as.trim().length < 3)) problems.push("named_as is empty or too short");
    else if (!containsWholeName(e.quote, name)) problems.push(`the quote does not name ${e.named_as !== undefined ? `"${e.named_as}"` : "the city"}, and no list_item is given`);
  }
  if (e.human_driver !== undefined) {
    if (e.human_driver !== true) problems.push("human_driver can only be true: an entry sets the mark and never clears it");
    else if (typeof e.quote === "string" && !saysHumanDrives(e.quote)) problems.push("human_driver is set but the quote does not say a human is driving or in the driver's seat");
  }
  if (e.create !== undefined) {
    if (typeof e.create !== "object" || e.create === null) problems.push("create is not an object");
    else {
      const hasLike = e.create.metro_like !== undefined;
      const hasPlace = e.create.place !== undefined;
      if (hasLike === hasPlace) problems.push("create needs exactly one of metro_like (a city already on file in the same metro area) and place");
      else if (hasLike && (typeof e.create.metro_like !== "string" || e.create.metro_like.trim().length < 3)) problems.push("create.metro_like is empty or too short");
      else if (hasPlace) problems.push(...placeProblems(e.create.place));
      if (e.create.launch_date !== undefined && !isDate(e.create.launch_date)) problems.push("create.launch_date is not a date");
    }
    if (e.changes_status) problems.push("create and changes_status cannot both be set: a new row has no status to change");
    if (e.status === "paused") problems.push("a row cannot be created as paused");
  }
  if (e.public_access_date !== undefined) {
    if (!isDate(e.public_access_date)) problems.push("public_access_date is not a date");
    if (e.status !== "public") problems.push("public_access_date is given but the status is not public");
    if (!e.changes_status && !e.create) problems.push("public_access_date is given without changes_status or create");
  }
  return problems;
}

// Every <ul> and <ol> element of a page, nested ones included, as
// [start, end) offsets. Nested ones matter: Waymo's FAQ is itself a list of
// questions, and the list of cities sits inside one of its entries (found
// 2026-12-24, when seven rows were skipped because only outermost lists
// were read).
function allLists(html: string): [number, number][] {
  const lists: [number, number][] = [];
  const tag = /<(\/?)(ul|ol)\b[^>]*>/gi;
  const open: number[] = [];
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    if (m[1] === "") open.push(m.index);
    else if (open.length > 0) lists.push([open.pop()!, m.index + m[0].length]);
  }
  return lists.sort((x, y) => x[0] - y[0]);
}

// The whole text of each top-level entry of one list. An entry with two
// paragraphs ("Boston", "(coming soon)") is one entry, "Boston (coming
// soon)", and so is not "Boston" (Codex review, pull request 63). Anything
// nested inside an entry is part of that entry.
function listEntries(listHtml: string): string[] {
  const entries: string[] = [];
  const tag = /<(\/?)(ul|ol|li)\b[^>]*>/gi;
  let depth = 0;
  let from = -1;
  const close = (at: number) => {
    if (from >= 0) entries.push(passagesFromHtml(listHtml.slice(from, at)).map((p) => p.text).join(" "));
    from = -1;
  };
  for (let m = tag.exec(listHtml); m; m = tag.exec(listHtml)) {
    const name = m[2].toLowerCase();
    if (name === "li") {
      if (depth !== 1) continue;
      close(m.index);
      if (m[1] === "") from = m.index;
    } else if (m[1] === "") {
      depth++;
    } else {
      if (depth === 1) close(m.index);
      depth--;
    }
  }
  return entries;
}

// Is `item` an entry of the list that directly follows `quote` on the page?
//
// The list is a real HTML list, and the quote must be in the last block of
// text before it. So a short heading and another list further down ("Coming
// soon", then "Boston") are not part of it, a city named elsewhere on the
// page does not count, and part of an entry ("Phoenix" for "Metro Phoenix")
// is not the entry (Codex review, pull request 63). Page text is read with
// the same page-to-text step as every other check.
export const LIST_ITEM_MAX = 40;
export function listItemFollows(html: string, quote: string, item: string, normalize: (s: string) => string): boolean {
  const q = normalize(quote);
  const want = normalize(item);
  if (!want || !q) return false;
  for (const [start, end] of allLists(html)) {
    const before = passagesFromHtml(html.slice(0, start));
    const last = before[before.length - 1];
    if (!last || !normalize(last.text).includes(q)) continue;
    if (listEntries(html.slice(start, end)).some((entry) => normalize(entry) === want)) return true;
  }
  return false;
}

// A quote too short for the shared quote check (lib/review/apply-plan.ts
// refuses anything under ten characters, and that rule is not touched) can
// still be a list's heading: "Up Next" on Waymo's rides page. Then the
// test is stricter than the one above, not looser. The heading must be the
// whole of the last text block before the list, not merely somewhere in
// it, and the city must be a whole entry of that list (lane 43b).
export const SHARED_QUOTE_MIN = 10;
export function isHeadingQuote(quote: string, normalize: (s: string) => string): boolean {
  return normalize(quote).length < SHARED_QUOTE_MIN;
}
export function listUnderHeading(html: string, heading: string, item: string, normalize: (s: string) => string): boolean {
  const h = normalize(heading);
  const want = normalize(item);
  if (!want || !h) return false;
  for (const [start, end] of allLists(html)) {
    const before = passagesFromHtml(html.slice(0, start));
    const last = before[before.length - 1];
    if (!last || normalize(last.text) !== h) continue;
    if (listEntries(html.slice(start, end)).some((entry) => normalize(entry) === want)) return true;
  }
  return false;
}

// One entry against one copy of its page: today's page, or the stored copy
// a reader will be shown. Both go through this, so a heading that is
// confirmed on the live page is confirmed the same way in the stored copy
// (Codex review, pull request 145: the stored copy still went through the
// shared quote check alone, which would have refused thirteen of fourteen
// entries that share one source).
export type PageCheck = { ok: true } | { ok: false; what: "quote"; why: string } | { ok: false; what: "list" };
export function confirmOnPage(
  html: string,
  e: Pick<CityStatusEntry, "quote" | "list_item">,
  normalize: (s: string) => string,
  quoteCheck: (html: string, quote: string) => "verified" | { notVerified: string },
): PageCheck {
  const heading = e.list_item !== undefined && isHeadingQuote(e.quote, normalize);
  if (!heading) {
    const quote = quoteCheck(html, e.quote);
    if (quote !== "verified") return { ok: false, what: "quote", why: quote.notVerified };
  }
  if (e.list_item !== undefined) {
    const found = heading ? listUnderHeading(html, e.quote, e.list_item, normalize) : listItemFollows(html, e.quote, e.list_item, normalize);
    if (!found) return { ok: false, what: "list" };
  }
  return { ok: true };
}

// Is `name` in `text` as whole words, in order?
export function containsWholeName(text: string, name: string): boolean {
  const clean = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const n = clean(name);
  return n !== "" && ` ${clean(text)} `.includes(` ${n} `);
}

// Why a list check failed, for the run's log: what the page has after the
// quote, as text blocks and as tags. Read-only; changes no decision.
export function explainList(html: string, quote: string, normalize: (s: string) => string): string {
  const q = normalize(quote);
  const blocks = passagesFromHtml(html).map((p) => p.text);
  const at = blocks.findIndex((b) => normalize(b).includes(q));
  if (at === -1) return "the quote is not in any block of the page's text";
  const after = blocks.slice(at + 1, at + 9).map((b) => JSON.stringify(b.slice(0, 40)));
  // Each list on the page: the text just before it and its first entry.
  const lists = allLists(html)
    .slice(0, 12)
    .map(([start, end]) => {
      const before = passagesFromHtml(html.slice(0, start));
      const first = listEntries(html.slice(start, end))[0] ?? "";
      return `[after ${JSON.stringify((before[before.length - 1]?.text ?? "").slice(-40))}: ${JSON.stringify(first.slice(0, 30))}]`;
    });
  return `quote found in block ${at + 1} of ${blocks.length}; next blocks: ${after.join(", ")}; lists on the page (${lists.length}): ${lists.join(" ")}`;
}

// Does a list entry name this city? "Metro Phoenix" names Phoenix; "Los
// Angeles" does not name Boston. Without this an entry could borrow another
// city's place on the list.
export function itemNamesCity(item: string, city: string): boolean {
  // Punctuation is a word break, so "Chicago, IL" names Chicago and
  // "St. Louis, MO" names St. Louis (lane 43b: Waymo's own list writes
  // every city with its state).
  const words = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const a = words(item);
  const b = words(city);
  if (!a || !b) return false;
  const whole = (hay: string, needle: string) => new RegExp(`(^| )${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(hay);
  return whole(a, b) || whole(b, a);
}

export interface CityRowOnFile {
  id: string;
  human_driver?: boolean;
  status: string;
  public_access_date: string | null;
  status_source_id: string | null;
  status_as_of: string | null;
  status_source_tier: string | null;
  notes: string | null;
}

export type CityPlan =
  | { action: "skip"; reason: string }
  | { action: "already" }
  | { action: "update"; fields: Record<string, string | boolean | null>; summary: string }
  | { action: "create"; fields: Record<string, string | boolean | null>; summary: string };

// What to do with one entry, given the row on file and the id of its
// source (null in a dry run, where no source row is made).
export function planCityUpdate(e: CityStatusEntry, row: CityRowOnFile | null, sourceId: string | null): CityPlan {
  if (!row) {
    if (!e.create) return { action: "skip", reason: `no ${e.company} row named "${e.city}" is on file, and the entry does not ask for one to be created` };
    // A new row, only from an entry the caller has already confirmed on
    // its page. The caller adds the company, program, metro area and
    // country; these are the fields the evidence itself supplies.
    const fields: Record<string, string | boolean | null> = { name: e.city, status: e.status, status_as_of: e.status_as_of, status_source_tier: e.tier };
    if (sourceId) fields.status_source_id = sourceId;
    if (e.create.launch_date) fields.launch_date = e.create.launch_date;
    if (e.status === "public" && e.public_access_date) fields.public_access_date = e.public_access_date;
    if (e.note) fields.notes = e.note;
    if (e.human_driver === true) fields.human_driver = true;
    return { action: "create", fields, summary: `new row, status ${e.status}; evidence ${e.publisher}, as of ${e.status_as_of}, ${e.tier}` };
  }
  const statusDiffers = row.status !== e.status;
  if (statusDiffers && !e.changes_status) {
    return { action: "skip", reason: `the status on file is "${row.status}", the entry says "${e.status}", and the entry is not marked as a change` };
  }
  // Never replace newer evidence with older.
  if (row.status_as_of && row.status_as_of > e.status_as_of) {
    return { action: "skip", reason: `the row already has evidence dated ${row.status_as_of}, newer than this entry's ${e.status_as_of}` };
  }
  const same =
    !statusDiffers &&
    row.status_as_of === e.status_as_of &&
    row.status_source_tier === e.tier &&
    sourceId !== null &&
    row.status_source_id === sourceId &&
    (e.human_driver !== true || row.human_driver === true) &&
    (e.public_access_date === undefined || row.public_access_date === e.public_access_date);
  if (same) return { action: "already" };

  const fields: Record<string, string | boolean | null> = { status_as_of: e.status_as_of, status_source_tier: e.tier };
  if (e.human_driver === true && row.human_driver !== true) fields.human_driver = true;
  if (sourceId) fields.status_source_id = sourceId;
  if (statusDiffers) fields.status = e.status;
  if (e.public_access_date !== undefined) fields.public_access_date = e.public_access_date;
  if (e.note && !(row.notes ?? "").includes(e.note)) fields.notes = [row.notes, e.note].filter(Boolean).join(" ");
  const change = statusDiffers ? `status ${row.status} -> ${e.status}` : `status stays ${row.status}`;
  return { action: "update", fields, summary: `${change}${fields.human_driver ? "; marked human-driven" : ""}; evidence ${e.publisher}, as of ${e.status_as_of}, ${e.tier}` };
}

export interface CityTally {
  updated: string[];
  already: string[];
  skipped: string[];
}

// A run that changed nothing and found nothing already in place did not
// work, whatever its exit path: it must fail loudly.
export function cityRunFailed(t: CityTally, entries: number): string | null {
  if (entries === 0) return "the file has no entries";
  if (t.updated.length === 0 && t.already.length === 0) return `none of the ${entries} entries could be applied`;
  return null;
}
