// lib/home-latest.ts
// The two "latest" lists under the homepage's scoreboard. Pure: each takes
// what a page already loads and picks the newest few.
// Spec: plans/lane-49-home-latest.md.
//
//   Latest disclosures: the newest figures companies have stated, each in
//     the company's own verified words, with the document it came from.
//   Latest changes: the newest lines of the changelog.
//
// Neither adds a fact. Both are a second door to pages that already exist
// (/earnings and /changelog), for a reader who wants what is new without
// looking for it.

import type { ChangelogDay, ChangelogEntry } from "./changelog";
import type { PublicEarningsEvent, PublicMention } from "./earnings-types";

export const DISCLOSURES_SHOWN = 5;
// One long filing would otherwise fill the list on its own.
export const DISCLOSURES_PER_DOCUMENT = 2;

export interface LatestDisclosure {
  mention: PublicMention;
  // The document it came from: its page here, its date, and what it is.
  href: string;
  eventDate: string;
  filerName: string;
  eventType: string;
  fiscalPeriod: string;
}

// A stated figure: a quote from which a number was read. A quote with no
// number in it is a statement, and belongs on the earnings pages.
export function statesFigure(m: Pick<PublicMention, "metricSlug" | "metricValue">): boolean {
  return m.metricSlug !== null && m.metricSlug !== "" && m.metricValue !== null && Number.isFinite(m.metricValue);
}

// Newest document first. Within a document, a figure that is published on
// the scoreboard comes before one that is not, then the order of the page.
// Every mention here is already approved: the timeline holds nothing else.
export function latestDisclosures(events: readonly PublicEarningsEvent[], shown = DISCLOSURES_SHOWN, perDocument = DISCLOSURES_PER_DOCUMENT): LatestDisclosure[] {
  const out: LatestDisclosure[] = [];
  const newestFirst = [...events].sort((a, b) => b.eventDate.localeCompare(a.eventDate) || a.slug.localeCompare(b.slug));
  for (const e of newestFirst) {
    if (out.length >= shown) break;
    const figures = e.mentions
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => statesFigure(m))
      .sort((a, b) => Number(b.m.promoted) - Number(a.m.promoted) || a.i - b.i)
      .slice(0, perDocument);
    for (const { m } of figures) {
      if (out.length >= shown) break;
      out.push({ mention: m, href: `/earnings/${e.slug}`, eventDate: e.eventDate, filerName: e.filerName, eventType: e.eventType, fiscalPeriod: e.fiscalPeriod });
    }
  }
  return out;
}

export const CHANGES_SHOWN = 5;

export interface LatestChange {
  date: string;
  entry: ChangelogEntry;
}

// The newest lines of the changelog, each with its day. `complete` is false
// when the days were built from a capped read: the oldest day may then be
// missing lines, and a line that gathers several rows may be short, so that
// day is left out.
export function latestChanges(days: readonly ChangelogDay[], complete: boolean, shown = CHANGES_SHOWN): LatestChange[] {
  const usable = complete ? days : days.slice(0, -1);
  const out: LatestChange[] = [];
  for (const day of usable) {
    for (const entry of day.entries) {
      if (out.length >= shown) return out;
      out.push({ date: day.date, entry });
    }
  }
  return out;
}

// How many lines the changelog holds beyond the ones shown, when that is
// known. Null when the read was capped: the true count is not known here.
export function moreChanges(days: readonly ChangelogDay[], complete: boolean, shownCount: number): number | null {
  if (!complete) return null;
  return Math.max(0, days.reduce((n, d) => n + d.entries.length, 0) - shownCount);
}
