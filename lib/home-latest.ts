// lib/home-latest.ts
// The two "latest" lists under the homepage's scoreboard. Pure: each takes
// what a page already loads and picks the newest few.
// Spec: plans/lane-49-home-latest.md.
//
//   Latest from earnings filings: the newest current operating figures
//     (not targets) companies
//     have stated in a filing or on a call, each in the company's own
//     verified words, with the document it came from. A figure a company
//     gave anywhere else (a blog post, say) is not here; when it reaches the
//     scoreboard it shows under Latest changes.
//   Latest changes: the newest lines of the changelog. A run of cities that
//     took the same status on one day is one line.
//
// Neither adds a fact. Both are a second door to pages that already exist
// (/earnings and /changelog), for a reader who wants what is new without
// looking for it.

import type { ChangelogDay, ChangelogEntry } from "./changelog";
import { resolvePromotionSlug } from "./earnings-mentions";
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

// An operating figure: one of the kinds the scoreboard measures (fleet,
// cities, rides, miles). A filing's revenue or capital spending is a stated
// figure too, and stays on the document's own page: on the first live look
// (2026-12-28) two of the five places went to a company's total revenue and
// its capital expenditure, which is not what this list is for.
//
// A target is not a current figure. A quote filed as guidance ("a pipeline
// of over 4,000 vehicles") carries a fleet number, and the list read it as
// the fleet. The owner chose on 2026-12-28 to keep targets off this list;
// they stay on the document's page under their Guidance label.
export const GUIDANCE_TYPE = "forward_guidance";
export function operatingFigure(m: Pick<PublicMention, "metricSlug" | "metricValue" | "mentionType">): boolean {
  if (m.mentionType === GUIDANCE_TYPE) return false;
  return statesFigure(m) && resolvePromotionSlug(m.metricSlug, m.mentionType) !== null;
}

const sameWords = (q: string) => q.replace(/\s+/g, " ").trim().toLowerCase();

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
      .filter(({ m }) => operatingFigure(m))
      .sort((a, b) => Number(b.m.promoted) - Number(a.m.promoted) || a.i - b.i)
      // One sentence, once. A document can hold a clause and the full
      // sentence it was cut from as two approved quotes with the same figure;
      // on 2026-12-31 the list showed both, one under the other. The shorter
      // is dropped where a longer quote of the same document contains it.
      .filter(({ m }, _, all) => !all.some((o) => o.m !== m && o.m.quoteText.length > m.quoteText.length && sameWords(o.m.quoteText).includes(sameWords(m.quoteText))))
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
  // Other cities folded into this line: the same operator, the same day, the
  // same new status, the same source. Empty for an ordinary line.
  alsoCities: string[];
  // How many changelog lines this one stands for.
  lines: number;
}

const STATUS = /^(.+): status$/;
const cityOf = (e: ChangelogEntry): string | null => e.what.match(STATUS)?.[1] ?? null;
// Two city lines that say the same thing about different cities.
const sameMove = (a: ChangelogEntry, b: ChangelogEntry): boolean =>
  a.kind === b.kind && a.who === b.who && a.from === b.from && a.to === b.to && a.asOf === b.asOf && a.tier === b.tier && a.sourceUrl === b.sourceUrl && !a.withheld && !b.withheld;

// The newest lines of the changelog, each with its day. Cities that took the
// same status on one day are one line: when Waymo's page listed fourteen
// cities as announced, the first five lines were five of the fourteen and
// nothing else showed. `complete` is false when the days were built from a
// capped read: the oldest day may then be missing lines, and a line that
// gathers several rows may be short, so that day is left out.
export function latestChanges(days: readonly ChangelogDay[], complete: boolean, shown = CHANGES_SHOWN): LatestChange[] {
  const usable = complete ? days : days.slice(0, -1);
  const out: LatestChange[] = [];
  for (const day of usable) {
    const lines: LatestChange[] = [];
    for (const entry of day.entries) {
      const city = cityOf(entry);
      const host = city === null ? undefined : lines.find((l) => cityOf(l.entry) !== null && sameMove(l.entry, entry));
      if (host) {
        host.alsoCities.push(city as string);
        host.lines += 1;
      } else lines.push({ date: day.date, entry, alsoCities: [], lines: 1 });
    }
    for (const line of lines) {
      if (out.length >= shown) return out;
      out.push(line);
    }
  }
  return out;
}

// "Baltimore, Boston, Charlotte and 11 more": the cities a folded line stands for.
export function foldedCities(change: LatestChange, show = 3): string {
  const names = [cityOf(change.entry) ?? "", ...change.alsoCities].filter((n) => n !== "").sort((a, b) => a.localeCompare(b));
  if (names.length <= show) return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  return `${names.slice(0, show).join(", ")} and ${names.length - show} more`;
}

// How many lines the changelog holds beyond the ones shown, when that is
// known. Null when the read was capped: the true count is not known here.
export function moreChanges(days: readonly ChangelogDay[], complete: boolean, shown: readonly LatestChange[]): number | null {
  if (!complete) return null;
  return Math.max(0, days.reduce((n, d) => n + d.entries.length, 0) - shown.reduce((n, c) => n + c.lines, 0));
}
