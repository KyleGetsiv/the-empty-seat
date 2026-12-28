// lib/changelog-feed.ts
// The change log as an Atom feed (RFC 4287), so a reader or a program can
// follow the site without visiting it. Spec: plans/lane-40-changelog.md,
// part 40c.
//
// Pure: no I/O, no clock. The feed is built from the same entries as the
// /changelog page, so the two cannot disagree: a figure the page withholds
// is withheld here, and a line the page groups is grouped here.

import { LICENSE } from "@/lib/data-export";
import type { ChangelogDay, ChangelogEntry } from "@/lib/changelog";

// The newest entries only. A feed reader asks often and wants what is new;
// the page and the table hold the rest.
export const FEED_LIMIT = 100;

export const FEED_PATH = "/changelog/feed.xml";
export const FEED_TITLE = "The Empty Seat: changelog";

// Feed and entry ids must never change, including when the site moves to
// its own domain, so they are tag URIs (RFC 4151) that name the site as it
// was when the log began, not addresses built from today's origin.
const TAG = "tag:the-empty-seat.vercel.app,2026";
export const FEED_ID = `${TAG}:changelog`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function entryId(id: string): string {
  return UUID.test(id) ? `urn:uuid:${id.toLowerCase()}` : `${TAG}:change:${encodeURIComponent(id)}`;
}

// A line that gathers several log rows is named for what it gathers (the
// day, the document, the company, published or withdrawn), not for any one
// row. A quote approved later the same day then updates the entry a reader
// already has, instead of arriving as a second entry with an overlapping
// count (Codex review, pull request 135).
export function feedEntryId(entry: Pick<ChangelogEntry, "id" | "groupKey">): string {
  return entry.groupKey ? `${TAG}:quotes:${encodeURIComponent(entry.groupKey)}` : entryId(entry.id);
}

// Text safe inside an element or an attribute. Characters XML 1.0 does not
// allow at all (most control characters) are dropped, since one of them
// makes the whole document unreadable to a strict parser.
export function xmlText(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function join(origin: string, path: string): string {
  return `${origin.replace(/\/+$/, "")}${path}`;
}

// The anchor of a day on /changelog. The page sets the same id.
export function dayAnchor(date: string): string {
  return `d-${date}`;
}

// What moved, as the page words it.
function movement(entry: ChangelogEntry): string {
  if (entry.withheld) return "a figure with no source on file, so it is not shown";
  if (entry.from !== null && entry.to !== null) return `${entry.from} to ${entry.to}`;
  if (entry.to !== null) return entry.to;
  if (entry.from !== null) return `was ${entry.from}`;
  return "changed";
}

export function entryTitle(entry: ChangelogEntry): string {
  return `${entry.kind}: ${entry.who}, ${entry.what}`;
}

// One line a reader can quote: the change, the date it describes, who
// stated it and where it came from.
export function entrySummary(entry: ChangelogEntry, origin: string): string {
  const parts = [`${entry.who}, ${entry.what}: ${movement(entry)}`];
  if (entry.asOf) parts.push(`as of ${entry.asOf}`);
  if (entry.tier) parts.push(entry.tier);
  if (!entry.withheld) {
    if (entry.sourceUrl) parts.push(`source: ${entry.sourceUrl}`);
    else if (entry.whatHref) parts.push(`the document: ${join(origin, entry.whatHref)}`);
    else parts.push("source not on file");
  }
  return parts.join(" · ");
}

// A timestamp as Atom wants it (RFC 3339, UTC). Null when it is not a date.
export function atomDate(value: string | undefined | null): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function isHttp(url: string | null): url is string {
  return !!url && /^https?:\/\//i.test(url);
}

export interface FeedInput {
  origin: string;
  days: readonly ChangelogDay[];
  // When each entry was recorded: the log row's id to its changed_at.
  changedAt: ReadonlyMap<string, string>;
  // The feed's date when there are no entries: the day the log began.
  began: string;
}

export function changelogAtom({ origin, days, changedAt, began }: FeedInput): string {
  const items: { entry: ChangelogEntry; date: string; updated: string }[] = [];
  for (const day of days) {
    for (const entry of day.entries) {
      if (items.length >= FEED_LIMIT) break;
      // The day is the fallback: an entry is never dropped for a bad stamp.
      items.push({ entry, date: day.date, updated: atomDate(changedAt.get(entry.id)) ?? atomDate(`${day.date}T00:00:00Z`) ?? `${began}T00:00:00Z` });
    }
  }
  const feedUpdated = items.reduce((max, i) => (i.updated > max ? i.updated : max), "") || atomDate(`${began}T00:00:00Z`) || `${began}T00:00:00Z`;

  const lines = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<feed xmlns="http://www.w3.org/2005/Atom">',
    `  <title>${xmlText(FEED_TITLE)}</title>`,
    `  <subtitle>${xmlText("Every figure added, updated, corrected or removed, each city status that moved and each set of earnings quotes published.")}</subtitle>`,
    `  <id>${xmlText(FEED_ID)}</id>`,
    `  <link rel="self" type="application/atom+xml" href="${xmlText(join(origin, FEED_PATH))}"/>`,
    `  <link rel="alternate" type="text/html" href="${xmlText(join(origin, "/changelog"))}"/>`,
    `  <updated>${feedUpdated}</updated>`,
    `  <author><name>The Empty Seat</name><uri>${xmlText(join(origin, "/"))}</uri></author>`,
    `  <rights>${xmlText(`${LICENSE.short} (${LICENSE.url}). Credit The Empty Seat and link to ${join(origin, "/data")}.`)}</rights>`,
  ];
  for (const { entry, date, updated } of items) {
    lines.push(
      "  <entry>",
      `    <id>${xmlText(feedEntryId(entry))}</id>`,
      `    <title>${xmlText(entryTitle(entry))}</title>`,
      `    <updated>${updated}</updated>`,
      `    <link rel="alternate" type="text/html" href="${xmlText(join(origin, `/changelog#${dayAnchor(date)}`))}"/>`,
    );
    // The source is linked only where the page links it.
    if (!entry.withheld && isHttp(entry.sourceUrl)) lines.push(`    <link rel="related" href="${xmlText(entry.sourceUrl)}"/>`);
    lines.push(`    <category term="${xmlText(entry.kind)}"/>`, `    <summary type="text">${xmlText(entrySummary(entry, origin))}</summary>`, "  </entry>");
  }
  lines.push("</feed>", "");
  return lines.join("\n");
}
