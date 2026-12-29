// lib/waymo-revenue.ts
// The Waymo revenue build. Pure. Spec: plans/lane-43-maps-and-financials.md (43d).
//
// The first model on the site, and it is kept apart from the record:
//
//   disclosed   a weekly paid ride count Waymo or Alphabet stated, with its
//               date and source. The only input from outside.
//   assumption  the fare per paid ride. Waymo discloses none. The owner set
//               $20 and the reader can change it.
//   model       everything worked out from those two: the pace between two
//               disclosures (a straight line), rides in a quarter, revenue.
//
// A model value is never a disclosed figure. Nothing in this file is read by
// the scoreboard, the data files or the changelog, and a test checks that.

import { figureBound } from "./figure-bound";

export const DEFAULT_FARE = 20;

// Where the one outside number in the fare note comes from (lane 56). Obi, a
// ride price tracker, simulated more than 94,000 requests in the San
// Francisco Bay Area between November 27, 2025 and January 1, 2026 and put
// Waymo's average price at $19.69. Read on 2026-12-28. It is context for
// the assumption, never an input: the build uses DEFAULT_FARE.
export const FARE_REASON_SOURCE = {
  url: "https://techcrunch.com/2026/01/27/the-price-gap-between-waymo-and-uber-is-narrowing",
  publisher: "TechCrunch",
  published: "2026-01-27",
} as const;
export const FARE_MIN = 1;
export const FARE_MAX = 200;

export interface RideRow {
  value: number;
  as_of: string;
  attribution: string;
  source_tier: string | null;
  stated_by: string | null;
  notes: string | null;
  source: { url: string; publisher: string } | null;
}

export interface RideDisclosure {
  asOf: string;
  weeklyRides: number;
  // The note on file says the source gave "more than" this number. Read by
  // lib/waymo-utilization.ts; the build itself enters a floor as the number.
  floor?: boolean;
  statedBy: string | null;
  sourceUrl: string;
  publisher: string;
}

export interface ExcludedRide {
  asOf: string;
  weeklyRides: number;
  statedBy: string | null;
  sourceUrl: string | null;
  why: string;
  // The note on file, shown when the note is the reason.
  note: string | null;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
export const dayNumber = (iso: string): number => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY_MS);
const isoOf = (day: number): string => new Date(day * DAY_MS).toISOString().slice(0, 10);

// The build multiplies every count by a fare, so a count that included rides
// nobody paid for is the wrong input: it would put a price on free rides.
// Nothing on a row marks that except its note, so the note is read for the
// plain statement. A count whose note makes it is not used, and is listed
// with the note in its own words. No other note is shown: the rest describe
// the record as it stood on the day they were written and go stale.
const NOT_ALL_PAID = /\bnot\s+(?:yet\s+|fully\s+|all\s+)?(?:paid|charged)\b/i;
export function notAllPaidNote(notes: string | null | undefined): string | null {
  const note = (notes ?? "").trim();
  return note !== "" && NOT_ALL_PAID.test(note) ? note : null;
}

// Which rows the build may stand on. A count is used only when the company
// stated it and the page it came from is on file. An investor's letter or a
// press estimate is listed under the build as not used, never drawn through.
export function usableDisclosures(rows: readonly RideRow[]): { used: RideDisclosure[]; excluded: ExcludedRide[] } {
  const used: RideDisclosure[] = [];
  const excluded: ExcludedRide[] = [];
  for (const r of rows) {
    const url = r.source?.url?.trim() ?? "";
    const base = { asOf: r.as_of, weeklyRides: Number(r.value), statedBy: r.stated_by };
    const out = (why: string, note: string | null = null) => excluded.push({ ...base, sourceUrl: url || null, why, note });
    const unpaid = notAllPaidNote(r.notes);
    if (!ISO.test(r.as_of) || !Number.isFinite(base.weeklyRides) || base.weeklyRides <= 0) out("the date or the count on file cannot be read");
    else if (r.attribution !== "company") out("not stated by Waymo or Alphabet");
    // The company's figure, but the tier was set by hand to say the page on
    // file is a press report of it.
    else if (r.source_tier !== "company_disclosed") out("the source on file is a press report, not the company's own statement");
    else if (!/^https:\/\/\S+$/.test(url)) out("no source is on file for it");
    else if (unpaid) out("its note on file says the rides counted were not all paid", unpaid);
    else used.push({ ...base, ...(figureBound(r.notes) === "floor" ? { floor: true } : {}), sourceUrl: url, publisher: r.source?.publisher ?? "source" });
  }
  // Oldest first; two counts on one day in a fixed order, lower first.
  used.sort((a, b) => a.asOf.localeCompare(b.asOf) || a.weeklyRides - b.weeklyRides);
  excluded.sort((a, b) => a.asOf.localeCompare(b.asOf));
  return { used, excluded };
}

// How a figure that is on file and not used is written in a "Not used" list.
// A published number needs a source (AGENTS.md), and being left out of a
// model does not excuse it: a figure with no source on file is named by its
// date and withheld, and one whose date or count cannot be read is named
// without either. Only a sourced, readable figure is printed, and the page
// links its source beside it. (Codex review, pull request 158.)
export function notUsedLine(e: { asOf: string; value: number; statedBy: string | null; sourceUrl: string | null; why: string }, thing: string, unit: string): { text: string; link: boolean } {
  const readable = ISO.test(e.asOf) && Number.isFinite(e.value) && e.value > 0;
  if (!readable) return { text: `A ${thing} on file cannot be read (its date or its count) and is not used`, link: false };
  if (!e.sourceUrl) return { text: `A ${thing} dated ${shortDay(e.asOf)} is on file with no source. It is withheld`, link: false };
  return { text: `${Math.round(e.value).toLocaleString("en-US")} ${unit}, ${shortDay(e.asOf)}${e.statedBy ? `, ${e.statedBy}` : ""}: ${e.why}`, link: true };
}

// The pace on a given day, on the straight line between the disclosures
// either side of it. Defined only from the first disclosure to the last.
export function paceOn(day: number, points: readonly RideDisclosure[]): number | null {
  if (points.length === 0) return null;
  const first = dayNumber(points[0].asOf);
  const last = dayNumber(points[points.length - 1].asOf);
  if (day < first || day > last) return null;
  for (let i = 0; i < points.length - 1; i++) {
    const a = dayNumber(points[i].asOf);
    const b = dayNumber(points[i + 1].asOf);
    if (day >= a && day <= b) {
      if (b === a) return points[i + 1].weeklyRides;
      return points[i].weeklyRides + ((points[i + 1].weeklyRides - points[i].weeklyRides) * (day - a)) / (b - a);
    }
  }
  return points[points.length - 1].weeklyRides;
}

// Paid rides from day `from` to day `to`: the area under that line, with the
// pace in rides per week and the span in days. Summed one stretch between
// two disclosures at a time, so two counts dated the same day are a step in
// the line and not a slope across the next stretch.
export function ridesBetween(from: number, to: number, points: readonly RideDisclosure[]): number {
  if (points.length < 2 || to <= from) return 0;
  let rides = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = dayNumber(points[i].asOf);
    const b = dayNumber(points[i + 1].asOf);
    if (b <= a) continue;
    const lo = Math.max(a, from);
    const hi = Math.min(b, to);
    if (hi <= lo) continue;
    const at = (day: number) => points[i].weeklyRides + ((points[i + 1].weeklyRides - points[i].weeklyRides) * (day - a)) / (b - a);
    rides += ((at(lo) + at(hi)) / 2) * ((hi - lo) / 7);
  }
  return rides;
}

export interface QuarterBuild {
  key: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  // The part of the quarter the line covers. The first quarter starts at
  // the first disclosure and the last ends at the latest one: nothing is
  // modelled before or after what Waymo has said.
  from: string;
  to: string;
  whole: boolean;
  days: number;
  // Model values.
  rides: number;
  averageWeeklyRides: number;
  // Disclosures dated inside this quarter.
  disclosed: RideDisclosure[];
}

function quarterDays(year: number, quarter: number): [number, number] {
  const start = Date.UTC(year, (quarter - 1) * 3, 1) / DAY_MS;
  const end = Date.UTC(year, quarter * 3, 1) / DAY_MS;
  return [start, end];
}

export function buildQuarters(points: readonly RideDisclosure[]): QuarterBuild[] {
  if (points.length < 2) return [];
  const first = dayNumber(points[0].asOf);
  const last = dayNumber(points[points.length - 1].asOf);
  if (last <= first) return [];
  const out: QuarterBuild[] = [];
  const startDate = new Date(first * DAY_MS);
  let year = startDate.getUTCFullYear();
  let quarter = Math.floor(startDate.getUTCMonth() / 3) + 1;
  for (;;) {
    const [qs, qe] = quarterDays(year, quarter);
    if (qs > last) break;
    const from = Math.max(qs, first);
    const to = Math.min(qe, last);
    if (to > from) {
      const rides = ridesBetween(from, to, points);
      const days = to - from;
      out.push({
        key: `${year}-Q${quarter}`,
        year,
        quarter: quarter as 1 | 2 | 3 | 4,
        from: isoOf(from),
        // The last day covered, not the day after it.
        to: isoOf(to === qe ? to - 1 : to),
        whole: from === qs && to === qe,
        days,
        rides,
        averageWeeklyRides: rides / (days / 7),
        disclosed: points.filter((p) => dayNumber(p.asOf) >= qs && dayNumber(p.asOf) < qe),
      });
    }
    quarter += 1;
    if (quarter === 5) {
      quarter = 1;
      year += 1;
    }
  }
  // The latest disclosure can fall on the first day of a quarter. Nothing is
  // modelled past it, so that quarter has no row. The count is listed in the
  // last row there is, with its own date beside it, so none goes missing.
  const placed = new Set(out.flatMap((q) => q.disclosed));
  const stray = points.filter((p) => !placed.has(p));
  if (stray.length > 0 && out.length > 0) out[out.length - 1] = { ...out[out.length - 1], disclosed: [...out[out.length - 1].disclosed, ...stray] };
  return out;
}

export interface YearBuild {
  year: number;
  rides: number;
  // All four quarters, each whole.
  whole: boolean;
  from: string;
  to: string;
  // Days the year's quarters cover, for the year's average weekly pace.
  days: number;
}

export function buildYears(quarters: readonly QuarterBuild[]): YearBuild[] {
  const byYear = new Map<number, QuarterBuild[]>();
  for (const q of quarters) byYear.set(q.year, [...(byYear.get(q.year) ?? []), q]);
  return [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, qs]) => ({
      year,
      rides: qs.reduce((sum, q) => sum + q.rides, 0),
      whole: qs.length === 4 && qs.every((q) => q.whole),
      from: qs[0].from,
      to: qs[qs.length - 1].to,
      days: qs.reduce((sum, q) => sum + q.days, 0),
    }));
}

// --- the build laid out as a statement ---------------------------------------
// One column per period, oldest on the left, each year's total after its last
// quarter: the layout of an income statement in a model. The rows are the
// page's to draw; this decides only the columns and what each holds.

export interface StatementColumn {
  key: string;
  kind: "quarter" | "year";
  year: number;
  // "Q4 2026" or "2026", and "to Dec 22" under it when the period is a part one.
  head: string;
  note: string | null;
  // Counts stated in the period. Empty for a year: its quarters carry them.
  disclosed: readonly RideDisclosure[];
  // Model values.
  averageWeeklyRides: number;
  rides: number;
}

const headAndNote = (label: string): { head: string; note: string | null } => {
  const cut = label.indexOf(", ");
  return cut < 0 ? { head: label, note: null } : { head: label.slice(0, cut), note: label.slice(cut + 2) };
};

export function statementColumns(quarters: readonly QuarterBuild[], years: readonly YearBuild[]): StatementColumn[] {
  const out: StatementColumn[] = [];
  for (const [i, q] of quarters.entries()) {
    out.push({ key: q.key, kind: "quarter", year: q.year, ...headAndNote(quarterLabel(q)), disclosed: q.disclosed, averageWeeklyRides: q.averageWeeklyRides, rides: q.rides });
    const yearEnds = i === quarters.length - 1 || quarters[i + 1].year !== q.year;
    const y = yearEnds ? years.find((x) => x.year === q.year) : undefined;
    if (y) out.push({ key: `${y.year}`, kind: "year", year: y.year, ...headAndNote(yearLabel(y)), disclosed: [], averageWeeklyRides: y.days > 0 ? y.rides / (y.days / 7) : 0, rides: y.rides });
  }
  return out;
}

// A statement keeps one unit down a row. Rides are in thousands and dollars
// in millions, and the table says so once. A model value is rounded to the
// unit; a stated count is never rounded past one decimal.
export function modelThousands(n: number): string {
  return Math.round(n / 1000).toLocaleString("en-US");
}
export function statedThousands(n: number): string {
  return (n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 });
}
export function modelMillions(n: number): string {
  return (n / 1_000_000).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}
export function fareCell(fare: number): string {
  return `$${fare.toFixed(2)}`;
}
export function monthDay(iso: string): string {
  return shortDay(iso).replace(/, \d{4}$/, "");
}
// The date under a stated count. The column's heading already gives the
// year, so the day is enough, except for a latest count dated on a quarter's
// first day: that one sits in the column before it, and a January 1 there
// belongs to the next year. It keeps its year.
export function statedDate(iso: string, columnYear: number): string {
  return Number(iso.slice(0, 4)) === columnYear ? monthDay(iso) : shortDay(iso);
}

// The fare a reader typed, or why it cannot be used.
export function readFare(input: string): { fare: number } | { problem: string } {
  const text = input.trim().replace(/^\$/, "");
  if (text === "") return { problem: "Enter a fare in dollars." };
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return { problem: "Enter a number, such as 20 or 17.50." };
  const fare = Number(text);
  if (fare < FARE_MIN || fare > FARE_MAX) return { problem: `Enter a fare from $${FARE_MIN} to $${FARE_MAX}.` };
  return { fare };
}

// --- how the numbers are written ---------------------------------------------

// A model value is rounded where it is shown: it is not known to the ride.
export function showRides(n: number): string {
  if (n >= 999_500) return `${(n / 1_000_000).toFixed(n >= 99_950_000 ? 0 : 1)}M`;
  return (Math.round(n / 1000) * 1000).toLocaleString("en-US");
}

export function showDollars(n: number): string {
  if (n >= 999_500_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 99_950_000) return `$${Math.round(n / 1_000_000)}M`;
  if (n >= 999_500) return `$${(n / 1_000_000).toFixed(1)}M`;
  return `$${Math.round(n / 1000)}K`;
}

export function showFare(fare: number): string {
  return Number.isInteger(fare) ? `$${fare}` : `$${fare.toFixed(2)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

export function quarterLabel(q: QuarterBuild): string {
  const base = `Q${q.quarter} ${q.year}`;
  if (q.whole) return base;
  const [qs, qe] = quarterDays(q.year, q.quarter);
  const startsLate = dayNumber(q.from) > qs;
  const endsEarly = dayNumber(q.to) < qe - 1;
  const monthDay = (iso: string) => shortDay(iso).replace(/, \d{4}$/, "");
  if (startsLate && endsEarly) return `${base}, ${monthDay(q.from)} to ${monthDay(q.to)}`;
  return startsLate ? `${base}, from ${monthDay(q.from)}` : `${base}, to ${monthDay(q.to)}`;
}

export function yearLabel(y: YearBuild): string {
  if (y.whole) return String(y.year);
  const monthDay = (iso: string) => shortDay(iso).replace(/, \d{4}$/, "");
  const startsLate = !y.from.endsWith("-01-01");
  const endsEarly = !y.to.endsWith("-12-31");
  if (startsLate && endsEarly) return `${y.year}, ${monthDay(y.from)} to ${monthDay(y.to)}`;
  return startsLate ? `${y.year}, from ${monthDay(y.from)}` : `${y.year}, to ${monthDay(y.to)}`;
}

// --- the page's first sentences ---------------------------------------------

// The latest disclosed pace, held for a year, at the fare. One disclosed
// number, one assumption, one multiplication.
export function runRate(latest: RideDisclosure, fare: number): number {
  return latest.weeklyRides * 52 * fare;
}

export function revenueTakeaway(latest: RideDisclosure | null, fare: number): string {
  if (!latest) return "Waymo has disclosed no weekly count of paid rides that is on file here, so there is nothing to build from.";
  return `At ${showFare(fare)} a ride, Waymo's latest disclosed pace of ${latest.weeklyRides.toLocaleString("en-US")} paid rides a week comes to ${showDollars(runRate(latest, fare))} a year. Waymo discloses rides and no fare, so every dollar figure on this page is a model.`;
}

// --- the download -----------------------------------------------------------

const csvCell = (v: string | number): string => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// Where the build is served as a file. The live site check reads this path
// to hold the file to the model's rules and not the scoreboard export's.
export const REVENUE_BUILD_FILE = "/waymo/financials/revenue-build.csv";

export const CSV_HEADER = ["quarter", "covered_from", "covered_to", "whole_quarter", "paid_rides_model", "average_weekly_paid_rides_model", "fare_usd_assumption", "revenue_usd_model", "disclosed_in_quarter"] as const;

export function revenueCsv(quarters: readonly QuarterBuild[], fare: number): string {
  const lines = [CSV_HEADER.join(",")];
  for (const q of quarters) {
    const disclosed = q.disclosed.map((d) => `${d.asOf}: ${d.weeklyRides} paid rides a week (${d.sourceUrl})`).join("; ");
    // Revenue is worked from the rides as written in the file, so a reader
    // who multiplies the two columns gets the third exactly.
    const rides = Math.round(q.rides);
    lines.push([`Q${q.quarter} ${q.year}`, q.from, q.to, q.whole ? "yes" : "no", rides, Math.round(q.averageWeeklyRides), fare, Math.round(rides * fare * 100) / 100, disclosed].map(csvCell).join(","));
  }
  return `${lines.join("\n")}\n`;
}
