// The changelog as an Atom feed. No database.
// Run: npx tsx scripts/test-changelog-feed.ts
// Plan: plans/lane-40-changelog.md (part 40c).

import { strict as assert } from "assert";
import { existsSync, readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChangelogBody } from "@/components/changelog/ChangelogBody";
import { LOG_BEGAN, buildChangelog, type ChangeLookups, type ChangeRow } from "@/lib/changelog";
import { FEED_ID, FEED_LIMIT, FEED_PATH, atomDate, changelogAtom, dayAnchor, entryId, entrySummary, feedEntryId, xmlText } from "@/lib/changelog-feed";
import { MACHINE_FILES, checkPage, machineFileFindings } from "@/lib/checks/live-site";
import { llmsText } from "@/lib/site-map";

let failures = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}

const ORIGIN = "https://example.test";
const WAYMO_CO = "c-waymo";
const ALPHABET = "c-alphabet";
const lookups: ChangeLookups = {
  companies: new Map([
    [WAYMO_CO, { name: "Waymo" }],
    [ALPHABET, { name: "Alphabet" }],
  ]),
  programs: new Map([["p-waymo", { name: "Waymo One", slug: "waymo-one" }]]),
  programByCompany: new Map([[WAYMO_CO, { name: "Waymo One", slug: "waymo-one" }]]),
  rankedSlugs: new Set(["waymo-one"]),
  sources: new Map([
    ["s-1", { url: "https://waymo.test/year?a=1&b=2" }],
    ["s-odd", { url: "javascript:alert(1)" }],
  ]),
  events: new Map([["e-1", { slug: "alphabet-q3-2026-earnings-call", label: "Alphabet Q3 2026: Earnings call" }]]),
};

let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const row = (over: Partial<ChangeRow>): ChangeRow => ({
  id: uuid(),
  changed_at: "2026-12-28T10:00:00.123456+00:00",
  table_name: "disclosed_metrics",
  record_id: "r-1",
  company_id: WAYMO_CO,
  program_id: null,
  earnings_event_id: null,
  subject: "fleet_size",
  field: "value",
  old_value: null,
  new_value: "7000",
  as_of: "2026-12-22",
  source_id: "s-1",
  source_tier: "company_disclosed",
  kind: "added",
  ...over,
});

const feed = (rows: ChangeRow[]) => changelogAtom({ origin: ORIGIN, days: buildChangelog(rows, lookups), changedAt: new Map(rows.map((r) => [r.id, r.changed_at])), began: LOG_BEGAN });

// A strict enough reading of XML to catch what breaks a feed reader: a tag
// left open or closed out of order, a bare "&" or "<", an unquoted attribute.
function wellFormed(xml: string): string | null {
  const body = xml.replace(/^<\?xml [^?]*\?>\s*/, "");
  if (body === xml) return "no XML declaration";
  const stack: string[] = [];
  const token = /<(\/?)([A-Za-z][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|([^<]+)|(<)/g;
  let m: RegExpExecArray | null;
  let roots = 0;
  while ((m = token.exec(body))) {
    if (m[6]) return `stray "<" at ${m.index}`;
    if (m[5] !== undefined) {
      if (/&(?!(amp|lt|gt|quot|apos);)/.test(m[5])) return `bare "&" in text: ${m[5].slice(0, 40)}`;
      if (stack.length === 0 && m[5].trim() !== "") return "text outside the root";
      continue;
    }
    if (/&(?!(amp|lt|gt|quot|apos);)/.test(m[3] ?? "")) return `bare "&" in an attribute of <${m[2]}>`;
    if (m[1]) {
      if (stack.pop() !== m[2]) return `</${m[2]}> closes the wrong tag`;
    } else if (!m[4]) {
      if (stack.length === 0) roots++;
      stack.push(m[2]);
    }
  }
  if (stack.length > 0) return `<${stack[stack.length - 1]}> is never closed`;
  return roots === 1 ? null : `${roots} root elements`;
}

const entriesOf = (xml: string) => xml.split("<entry>").slice(1).map((e) => e.slice(0, e.indexOf("</entry>")));
const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}[^>]*>([^<]*)</${name}>`))?.[1] ?? null;

test("1. an empty log is a valid feed dated the day the log began", () => {
  const xml = feed([]);
  assert.equal(wellFormed(xml), null);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">'));
  assert.equal(entriesOf(xml).length, 0);
  assert.ok(xml.includes("<updated>2026-12-28T00:00:00Z</updated>"));
  assert.ok(xml.includes(`<id>${FEED_ID}</id>`));
  assert.ok(xml.includes(`<link rel="self" type="application/atom+xml" href="${ORIGIN}/changelog/feed.xml"/>`));
  assert.ok(xml.includes(`<link rel="alternate" type="text/html" href="${ORIGIN}/changelog"/>`));
  assert.ok(xml.includes("<author><name>The Empty Seat</name>"));
  assert.ok(xml.includes("CC BY 4.0"));
  assert.deepEqual(machineFileFindings(FEED_PATH, xml), []);
});

test("2. each change is one entry with an id, a title, the moment it was recorded and the page's own words", () => {
  const rows = [
    row({ changed_at: "2026-12-28T09:00:00+00:00" }),
    row({ changed_at: "2026-12-29T09:30:15.5+00:00", kind: "updated", old_value: "7000", new_value: "7500", as_of: "2027-01-05" }),
    row({ changed_at: "2026-12-29T11:00:00+00:00", kind: "corrected", subject: "weekly_rides", old_value: "925000", new_value: "926000" }),
  ];
  const xml = feed(rows);
  assert.equal(wellFormed(xml), null);
  const entries = entriesOf(xml);
  assert.equal(entries.length, 3);
  // Newest first, and the feed's date is the newest entry's.
  assert.deepEqual(entries.map((e) => tag(e, "title")), ["Correction: Waymo One, Rides per week", "Update: Waymo One, Fleet size", "New: Waymo One, Fleet size"]);
  assert.deepEqual(entries.map((e) => tag(e, "updated")), ["2026-12-29T11:00:00Z", "2026-12-29T09:30:15Z", "2026-12-28T09:00:00Z"]);
  assert.ok(xml.slice(0, xml.indexOf("<entry>")).includes("<updated>2026-12-29T11:00:00Z</updated>"));
  assert.equal(tag(entries[1], "id"), `urn:uuid:${rows[1].id}`);
  assert.equal(tag(entries[1], "summary"), "Waymo One, Fleet size: 7,000 to 7,500 · as of Jan 5, 2027 · company · source: https://waymo.test/year?a=1&amp;b=2");
  assert.ok(entries[1].includes('<category term="Update"/>'));
  // Each entry opens the page at its day, and links the source the page links.
  assert.ok(entries[1].includes(`<link rel="alternate" type="text/html" href="${ORIGIN}/changelog#d-2026-12-29"/>`));
  assert.ok(entries[1].includes('<link rel="related" href="https://waymo.test/year?a=1&amp;b=2"/>'));
  assert.deepEqual(machineFileFindings(FEED_PATH, xml), []);
});

test("3. the feed says exactly what the page says, entry for entry", () => {
  const rows = [
    row({}),
    row({ kind: "updated", old_value: "7000", new_value: "7500", changed_at: "2026-12-29T09:00:00+00:00" }),
    row({ table_name: "cities", subject: "Austin", field: "status", old_value: "employee_only", new_value: "public_driverless", program_id: "p-waymo", changed_at: "2026-12-30T09:00:00+00:00", as_of: "2026-12-30" }),
    row({ kind: "removed", old_value: "12", new_value: null, changed_at: "2026-12-31T09:00:00+00:00" }),
  ];
  const days = buildChangelog(rows, lookups);
  const page = renderToStaticMarkup(createElement(ChangelogBody, { days, truncated: false })).replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");
  const entries = entriesOf(feed(rows));
  assert.equal(entries.length, days.reduce((sum, d) => sum + d.entries.length, 0));
  for (const day of days) {
    for (const e of day.entries) {
      // The movement text ("7,000 to 7,500", "was 12") is on the page as written in the feed.
      const moved = entrySummary(e, ORIGIN).split(" · ")[0];
      assert.ok(page.includes(moved), `the page does not say: ${moved}`);
    }
  }
  // And every day the feed links to is an anchor on the page.
  const html = renderToStaticMarkup(createElement(ChangelogBody, { days, truncated: false }));
  for (const day of days) assert.ok(html.includes(`id="${dayAnchor(day.date)}"`), day.date);
  assert.ok(html.includes(`href="${FEED_PATH}"`), "the page links its feed");
});

test("4. a figure with no source is listed and its numbers are not in the feed", () => {
  const xml = feed([row({ source_id: null, old_value: "4100", new_value: "4321", kind: "corrected" })]);
  assert.equal(wellFormed(xml), null);
  const [entry] = entriesOf(xml);
  assert.equal(tag(entry, "summary"), "Waymo One, Fleet size: a figure with no source on file, so it is not shown · company");
  assert.ok(!xml.includes("4321") && !xml.includes("4,321") && !xml.includes("4100") && !xml.includes("4,100"));
  assert.ok(!entry.includes('rel="related"'));
});

test("5. quotes approved for one document are one entry, linked to the document", () => {
  const rows = [1, 2, 3].map(() => row({ table_name: "waymo_mentions", company_id: ALPHABET, earnings_event_id: "e-1", subject: "mention", field: "status", source_id: null, source_tier: null, as_of: null, new_value: "approved" }));
  const xml = feed(rows);
  const entries = entriesOf(xml);
  assert.equal(entries.length, 1);
  assert.equal(tag(entries[0], "title"), "New: Alphabet, Alphabet Q3 2026: Earnings call");
  assert.equal(tag(entries[0], "summary"), `Alphabet, Alphabet Q3 2026: Earnings call: 3 quotes published · the document: ${ORIGIN}/earnings/alphabet-q3-2026-earnings-call`);
  assert.equal(wellFormed(xml), null);
});

test("5b. a quote approved later the same day updates the entry a reader already has", () => {
  const mention = (over: Partial<ChangeRow>) => row({ table_name: "waymo_mentions", company_id: ALPHABET, earnings_event_id: "e-1", subject: "mention", field: "status", source_id: null, source_tier: null, as_of: null, new_value: "approved", ...over });
  const morning = [mention({ changed_at: "2026-12-29T09:00:00+00:00" })];
  const evening = [...morning, mention({ changed_at: "2026-12-29T18:00:00+00:00" })];
  const before = entriesOf(feed(morning));
  const after = entriesOf(feed(evening));
  assert.equal(before.length, 1);
  assert.equal(after.length, 1);
  // Same id, so a feed reader replaces the entry; a later date and a new count, so it shows as updated.
  assert.equal(tag(after[0], "id"), tag(before[0], "id"));
  assert.ok(tag(before[0], "summary")!.includes("1 quote published"));
  assert.ok(tag(after[0], "summary")!.includes("2 quotes published"));
  assert.equal(tag(before[0], "updated"), "2026-12-29T09:00:00Z");
  assert.equal(tag(after[0], "updated"), "2026-12-29T18:00:00Z");
  // The id names the group, not a row, and is not built from the site's address.
  assert.ok(tag(after[0], "id")!.startsWith("tag:the-empty-seat.vercel.app,2026:quotes:"));
  for (const r of evening) assert.ok(!tag(after[0], "id")!.includes(r.id));
  // A different day, a different document, a different company and a withdrawal are each their own entry.
  const others = [
    mention({ changed_at: "2026-12-30T09:00:00+00:00" }),
    mention({ earnings_event_id: "e-2" }),
    mention({ company_id: WAYMO_CO }),
    mention({ kind: "removed" }),
  ];
  const ids = entriesOf(feed([...evening, ...others])).map((e) => tag(e, "id"));
  assert.equal(ids.length, 5);
  assert.equal(new Set(ids).size, 5);
  // An ordinary change keeps its row id.
  const plain = row({});
  assert.equal(feedEntryId(buildChangelog([plain], lookups)[0].entries[0]), `urn:uuid:${plain.id}`);
  assert.equal(wellFormed(feed([...evening, ...others])), null);
});

test("6. text from the database cannot break the document or add a link", () => {
  assert.equal(xmlText(`A&B <b>"x"</b> 'y'`), "A&amp;B &lt;b&gt;&quot;x&quot;&lt;/b&gt; &apos;y&apos;");
  assert.equal(xmlText("a\u0000b\u0008c\u001fd\ne\tf"), "abcd\ne\tf");
  const hostile = new Map(lookups.programs);
  const odd: ChangeLookups = { ...lookups, programs: hostile, programByCompany: new Map([[WAYMO_CO, { name: 'Way</title><entry>&"mo', slug: "waymo-one" }]]) };
  const rows = [row({ subject: "x]]></summary><script>", source_id: "s-odd" })];
  const xml = changelogAtom({ origin: ORIGIN, days: buildChangelog(rows, odd), changedAt: new Map(), began: LOG_BEGAN });
  assert.equal(wellFormed(xml), null);
  assert.equal(entriesOf(xml).length, 1);
  assert.ok(!xml.includes("<script>"));
  // A source that is not a web address is never made a link.
  assert.ok(!xml.includes('rel="related"'));
  assert.deepEqual(machineFileFindings(FEED_PATH, xml), []);
});

test("7. ids never change: with the address of the site, or with the case of the row id", () => {
  const r = row({});
  const a = changelogAtom({ origin: ORIGIN, days: buildChangelog([r], lookups), changedAt: new Map(), began: LOG_BEGAN });
  const b = changelogAtom({ origin: "https://theemptyseat.example", days: buildChangelog([r], lookups), changedAt: new Map(), began: LOG_BEGAN });
  assert.equal(tag(entriesOf(a)[0], "id"), tag(entriesOf(b)[0], "id"));
  assert.ok(b.includes(`<id>${FEED_ID}</id>`) && !FEED_ID.includes("example"));
  assert.equal(entryId("ABCDEF00-0000-4000-8000-000000000001"), "urn:uuid:abcdef00-0000-4000-8000-000000000001");
  assert.equal(entryId("id 7"), "tag:the-empty-seat.vercel.app,2026:change:id%207");
  // A row with no usable stamp is still listed, dated to its day.
  assert.equal(tag(entriesOf(a)[0], "updated"), "2026-12-28T00:00:00Z");
  assert.equal(atomDate("not a date"), null);
  assert.equal(atomDate("2026-12-28T10:00:00.123456+02:00"), "2026-12-28T08:00:00Z");
});

test("8. the feed holds the newest entries and no more", () => {
  const rows = Array.from({ length: FEED_LIMIT + 25 }, (_, i) => row({ record_id: `r-${i}`, changed_at: new Date(Date.UTC(2027, 0, 1, 0, i)).toISOString(), new_value: String(1000 + i) }));
  const xml = feed(rows);
  const entries = entriesOf(xml);
  assert.equal(entries.length, FEED_LIMIT);
  assert.equal(new Set(entries.map((e) => tag(e, "id"))).size, FEED_LIMIT);
  assert.ok(tag(entries[0], "summary")!.includes((1000 + FEED_LIMIT + 24).toLocaleString("en-US")), "the newest is first");
  assert.equal(wellFormed(xml), null);
});

test("9. the site check passes the real feed and fails a broken one", () => {
  const good = feed([row({}), row({ kind: "updated", old_value: "1", new_value: "2" })]);
  assert.deepEqual(checkPage(FEED_PATH, 200, good), []);
  const errors = (body: string) => machineFileFindings(FEED_PATH, body).filter((f) => f.kind === "error").map((f) => f.check);
  assert.deepEqual(errors("<!DOCTYPE html><html><body>This page could not be found</body></html>"), ["file is an error page"]);
  assert.deepEqual(errors('<?xml version="1.0"?><rss></rss>'), ["feed is not an Atom document"]);
  assert.deepEqual(errors(good.replace("</feed>", "")), ["feed is not an Atom document"]);
  assert.deepEqual(errors(good.replace(/  <updated>[^<]+<\/updated>\n  <author>/, "  <author>")), ["feed has no id, title or date of its own"]);
  assert.deepEqual(errors(good.replace(`${ORIGIN}/changelog/feed.xml`, "http://localhost:3000/changelog/feed.xml")), ["feed does not name its own address"]);
  assert.deepEqual(errors(good.replace(/    <id>urn:uuid:[^<]+<\/id>\n/, "")), ["feed entry is missing its id, title or date"]);
  const twice = good.replace(/<id>urn:uuid:[^<]+<\/id>/g, "<id>urn:uuid:same</id>");
  assert.deepEqual(errors(twice), ["feed entry id is repeated"]);
  assert.deepEqual(errors(good.replace(`${ORIGIN}/changelog#`, `${ORIGIN}/admin/review#`)), ["feed entry links to an address it should not"]);
  assert.deepEqual(checkPage(FEED_PATH, 500, "").map((f) => f.check), ["page did not load"]);
  assert.ok(!good.includes("\u2014"));
});

test("10. the feed is reachable: a route, the page's head, llms.txt, the site check and the refresh helper", () => {
  assert.ok(existsSync("app/(public)/changelog/feed.xml/route.ts"));
  const route = readFileSync("app/(public)/changelog/feed.xml/route.ts", "utf8");
  assert.ok(route.includes("export const revalidate = 3600;") && route.includes("application/atom+xml; charset=utf-8"));
  // Built from the same read and the same builder as the page.
  assert.ok(route.includes("getChangelog()") && route.includes("buildChangelog(rows, lookups)"));
  const page = readFileSync("app/(public)/changelog/page.tsx", "utf8");
  assert.ok(page.includes('"application/atom+xml"') && page.includes("FEED_PATH"));
  assert.equal(FEED_PATH, "/changelog/feed.xml");
  assert.ok((MACHINE_FILES as readonly string[]).includes(FEED_PATH));
  assert.ok(llmsText(ORIGIN, []).includes(`${ORIGIN}${FEED_PATH}`));
  assert.ok(readFileSync("lib/revalidate-figures.ts", "utf8").includes(`revalidatePath("${FEED_PATH}")`));
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall changelog feed tests passed");
