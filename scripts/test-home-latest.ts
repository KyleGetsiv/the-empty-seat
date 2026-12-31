// The homepage's two "latest" lists: the newest stated figures and the
// newest changelog lines. No database.
// Run: npx tsx scripts/test-home-latest.ts
// Plan: plans/lane-49-home-latest.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LatestChanges } from "@/components/home/LatestChanges";
import { LatestDisclosures } from "@/components/home/LatestDisclosures";
import type { ChangelogDay, ChangelogEntry } from "@/lib/changelog";
import { checkPage, visibleText } from "@/lib/checks/live-site";
import type { PublicEarningsEvent, PublicMention } from "@/lib/earnings-types";
import { MENTION_TYPES } from "@/lib/earnings-mentions";
import { CHANGES_SHOWN, DISCLOSURES_PER_DOCUMENT, DISCLOSURES_SHOWN, GUIDANCE_TYPE, foldedCities, latestChanges, latestDisclosures, moreChanges, operatingFigure, statesFigure } from "@/lib/home-latest";
import { PAGE_COPY } from "@/lib/page-copy";
import { voiceProblems } from "@/lib/voice";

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

const mention = (id: string, over: Partial<PublicMention> = {}): PublicMention => ({
  id, mentionType: "metric", quoteText: `Quote ${id} says the fleet reached 1,975 vehicles this quarter.`, speaker: null, confidence: "high", annotation: null,
  metricSlug: "fleet_size", metricValue: 1975, metricUnit: "vehicles", metricPeriod: null, promoted: false, locator: null, subjectName: "Pony.ai", ...over,
});
const statement = (id: string) => mention(id, { mentionType: "strategy", metricSlug: null, metricValue: null, metricUnit: null, quoteText: `Statement ${id} holds no number at all.` });
const event = (slug: string, eventDate: string, mentions: PublicMention[], over: Partial<PublicEarningsEvent> = {}): PublicEarningsEvent =>
  ({ id: slug, slug, companySlug: "pony-ai", fiscalPeriod: "Q3 2026", eventType: "8-K", eventDate, filerName: "Pony.ai", subjectName: "Pony.ai", subjects: ["Pony.ai"], processingStatus: "reviewed", reviewComplete: true,
    extractionChunks: 3, extractionModel: null, extractionVersion: 2, sourceUrl: "https://www.sec.gov/x", sourceTitle: null, sourcePublisher: null, mentions, presence: mentions.length ? "has_mentions" : "no_approved_mentions", ...over }) as PublicEarningsEvent;

test("1. a disclosure is a quote a number was read from; a statement with no number is not", () => {
  assert.equal(statesFigure(mention("a")), true);
  assert.equal(statesFigure(statement("b")), false);
  assert.equal(statesFigure({ metricSlug: "fleet_size", metricValue: null }), false);
  assert.equal(statesFigure({ metricSlug: null, metricValue: 5 }), false);
  assert.equal(statesFigure({ metricSlug: "", metricValue: 5 }), false);
  assert.equal(statesFigure({ metricSlug: "fleet_size", metricValue: NaN }), false);
  // Zero is a figure a company can state.
  assert.equal(statesFigure({ metricSlug: "fleet_size", metricValue: 0 }), true);
});

test("1b. the list holds operating figures: fleet, cities, rides and miles, not revenue or capital spending", () => {
  // Found on the first live look, 2026-12-28: two of five places went to WeRide's total revenue and Pony.ai's capex.
  const f = (metricSlug: string | null, mentionType: string, metricValue: number | null = 5) => operatingFigure({ metricSlug, mentionType, metricValue });
  for (const slug of ["fleet_size", "cities_count", "weekly_rides", "cumulative_trips", "autonomous_miles_cumulative"]) assert.equal(f(slug, "metric"), true, slug);
  for (const slug of ["revenue_usd", "capex_usd", "operating_loss_usd"]) assert.equal(f(slug, "financial"), false, slug);
  // A count of cities the model filed as "other" still counts, by the kind of mention it is.
  assert.equal(f("other", "city_count"), true);
  assert.equal(f("other", "strategy"), false);
  assert.equal(f("fleet_size", "fleet_size", null), false, "no number, no figure");
  const got = latestDisclosures([event("doc", "2026-11-20", [mention("rev", { metricSlug: "revenue_usd", mentionType: "financial" }), mention("fleet"), mention("capex", { metricSlug: "capex_usd", mentionType: "financial" })])]);
  assert.deepEqual(got.map((d) => d.mention.id), ["fleet"]);
});


test("1c. a target is not a current figure: a quote filed as guidance stays off the list", () => {
  // Found on the live look, 2026-12-28: Pony.ai's "pipeline of over 4,000 Robotaxi vehicles" sat beside its fleet of 2,768.
  assert.equal(operatingFigure({ metricSlug: "fleet_size", mentionType: GUIDANCE_TYPE, metricValue: 4000 }), false);
  assert.equal(operatingFigure({ metricSlug: "other", mentionType: GUIDANCE_TYPE, metricValue: 4000 }), false);
  assert.equal(operatingFigure({ metricSlug: "fleet_size", mentionType: "fleet_size", metricValue: 2768 }), true);
  // The type is one the extraction vocabulary really has.
  assert.ok((MENTION_TYPES as readonly string[]).includes(GUIDANCE_TYPE));
  const got = latestDisclosures([event("doc", "2026-11-25", [mention("target", { mentionType: GUIDANCE_TYPE, metricValue: 4000 }), mention("fleet", { mentionType: "fleet_size", metricValue: 2768 })])]);
  assert.deepEqual(got.map((d) => d.mention.id), ["fleet"]);
  // A document that holds only a target gives the list nothing, and the next document fills the place.
  const two = latestDisclosures([event("new", "2026-11-25", [mention("t", { mentionType: GUIDANCE_TYPE })]), event("old", "2026-11-20", [mention("f")])]);
  assert.deepEqual(two.map((d) => d.mention.id), ["f"]);
  assert.match(PAGE_COPY.home.disclosuresRead, /targets/i);
});

test("2. newest document first, at most two from one document, five in all", () => {
  assert.deepEqual([DISCLOSURES_SHOWN, DISCLOSURES_PER_DOCUMENT], [5, 2]);
  const events = [
    event("old", "2026-05-01", [mention("o1"), mention("o2")]),
    event("newest", "2026-10-27", [statement("s1"), mention("n1"), mention("n2", { promoted: true }), mention("n3"), mention("n4")]),
    event("middle", "2026-08-12", [mention("m1")]),
    event("silent", "2026-11-30", [statement("s2"), statement("s3")]),
    event("empty", "2026-12-01", []),
    event("older", "2026-07-01", [mention("p1"), mention("p2"), mention("p3")]),
  ];
  const got = latestDisclosures(events);
  // The newest documents with no stated figure contribute nothing and do not use up a place.
  // Within the newest that has figures: the one published on the scoreboard first, then page order.
  assert.deepEqual(got.map((d) => d.mention.id), ["n2", "n1", "m1", "p1", "p2"]);
  assert.deepEqual(got.map((d) => d.href), ["/earnings/newest", "/earnings/newest", "/earnings/middle", "/earnings/older", "/earnings/older"]);
  assert.deepEqual([got[0].eventDate, got[0].filerName, got[0].eventType, got[0].fiscalPeriod], ["2026-10-27", "Pony.ai", "8-K", "Q3 2026"]);
  assert.ok(got.every((d) => operatingFigure(d.mention)));
  // The input is not reordered, and the same input gives the same list.
  assert.equal(events[0].slug, "old");
  assert.deepEqual(latestDisclosures(events), got);
  assert.deepEqual(latestDisclosures([]), []);
  assert.deepEqual(latestDisclosures(events, 1).map((d) => d.mention.id), ["n2"]);
  // Two documents dated the same day come in a fixed order.
  const tie = latestDisclosures([event("b-doc", "2026-10-27", [mention("b")]), event("a-doc", "2026-10-27", [mention("a")])]);
  assert.deepEqual(tie.map((d) => d.mention.id), ["a", "b"]);
});

const entry = (id: string, over: Partial<ChangelogEntry> = {}): ChangelogEntry => ({ id, kind: "New", who: "Tesla Robotaxi", whoHref: "/operators/tesla-robotaxi", what: `Figure ${id}`, whatHref: null, from: null, to: "2,295", asOf: "Dec 14, 2026", tier: "regulator", sourceUrl: "https://www.txdmv.gov/x.pdf", ...over });
const city = (id: string, name: string, over: Partial<ChangelogEntry> = {}): ChangelogEntry => entry(id, { who: "Waymo", whoHref: "/operators/waymo-one", what: `${name}: status`, to: "announced", asOf: "Dec 28, 2026", tier: "company", sourceUrl: "https://waymo.com/rides/", ...over });
const DAYS: ChangelogDay[] = [
  { date: "2026-12-28", entries: [entry("a", { kind: "Update", who: "Waymo", whoHref: "/operators/waymo-one", what: "Rides per week", from: "500,000", to: "925,000", tier: "company", sourceUrl: "https://waymo.com/blog/x" }), entry("b"), entry("c")] },
  { date: "2026-12-27", entries: [entry("d"), entry("e"), entry("f")] },
  { date: "2026-12-26", entries: [entry("g")] },
];

test("3. the newest changelog lines, each with its day, and nothing from a day that may be cut short", () => {
  assert.equal(CHANGES_SHOWN, 5);
  const got = latestChanges(DAYS, true);
  assert.deepEqual(got.map((c) => [c.entry.id, c.date, c.lines]), [["a", "2026-12-28", 1], ["b", "2026-12-28", 1], ["c", "2026-12-28", 1], ["d", "2026-12-27", 1], ["e", "2026-12-27", 1]]);
  assert.equal(moreChanges(DAYS, true, got), 2);
  assert.equal(moreChanges(DAYS, true, latestChanges(DAYS, true, 10)), 0);
  // A capped read: the oldest day may be missing lines, so it is not used, and no count of the rest is given.
  assert.deepEqual(latestChanges(DAYS, false, 10).map((c) => c.entry.id), ["a", "b", "c", "d", "e", "f"]);
  assert.equal(moreChanges(DAYS, false, got), null);
  assert.deepEqual(latestChanges([DAYS[0]], false), [], "one capped day is not trusted");
  assert.deepEqual(latestChanges([], true), []);
  assert.equal(moreChanges([], true, []), 0);
});

// The day Waymo's fourteen announced cities were written, with other lines among them.
const NAMES = ["Tokyo", "St. Louis", "Seattle", "Portland", "Pittsburgh", "Philadelphia", "New York", "New Orleans", "Minneapolis", "London", "Charlotte", "Chicago", "Boston", "Baltimore"];
const BUSY: ChangelogDay[] = [
  { date: "2026-12-28", entries: [...NAMES.slice(0, 6).map((n, i) => city(`w${i}`, n)), entry("tx1"), ...NAMES.slice(6).map((n, i) => city(`w${i + 6}`, n)), city("lv", "Las Vegas", { kind: "Update", from: "waitlist", to: "public" }), city("zx", "Austin", { who: "Zoox", to: "announced" })] },
  { date: "2026-12-27", entries: [city("old", "Denver"), entry("tx2")] },
];

test("3b. cities that took the same status on one day are one line, so one run cannot fill the list", () => {
  // Found on the first live look: all five lines were five of Waymo's fourteen announced cities.
  const got = latestChanges(BUSY, true);
  assert.deepEqual(got.map((c) => [c.entry.id, c.lines]), [["w0", 14], ["tx1", 1], ["lv", 1], ["zx", 1], ["old", 1]]);
  assert.equal(foldedCities(got[0]), "Baltimore, Boston, Charlotte and 11 more");
  assert.equal(got[0].alsoCities.length, 13);
  // Not folded together: a different status, a different operator, a different day.
  assert.deepEqual(got[2].alsoCities, []);
  assert.deepEqual(got[3].alsoCities, []);
  assert.deepEqual(got[4].alsoCities, [], "Denver was announced the day before and keeps its own line");
  // The count of what is left is in changelog lines, not in lines shown here.
  assert.equal(moreChanges(BUSY, true, got), 19 - 18);
  // Two or three cities are named in full.
  const pair = latestChanges([{ date: "2026-12-28", entries: [city("p1", "Tokyo"), city("p2", "London")] }], true);
  assert.equal(foldedCities(pair[0]), "London and Tokyo");
  // A different source, date or tier keeps a city on its own line: a folded line makes one claim.
  const mixed = latestChanges([{ date: "2026-12-28", entries: [city("m1", "Tokyo"), city("m2", "London", { sourceUrl: "https://waymo.com/blog/london" }), city("m3", "Boston", { tier: "press" }), city("m4", "Chicago", { asOf: "Dec 20, 2026" })] }], true);
  assert.deepEqual(mixed.map((c) => c.lines), [1, 1, 1, 1]);
  // A figure line is never folded, even when two say the same thing.
  assert.deepEqual(latestChanges([{ date: "2026-12-28", entries: [entry("f1"), entry("f2")] }], true).map((c) => c.lines), [1, 1]);
});

const DISCLOSURES = latestDisclosures([
  event("alphabet-q3", "2026-10-27", [mention("w", { subjectName: "Waymo", speaker: "Sundar Pichai", metricSlug: "weekly_rides", metricValue: 925000, metricUnit: "rides", promoted: true, quoteText: "Waymo is now serving more than 925,000 paid rides each week." })], { filerName: "Alphabet", eventType: "earnings_call" }),
  event("pony-q2", "2026-08-12", [mention("p")]),
]);

test("4. the disclosures section: the operator, the date, the quote, the figure and the document", () => {
  const html = renderToStaticMarkup(createElement(LatestDisclosures, { items: DISCLOSURES }));
  const text = visibleText(html).replace(/\s+/g, " ");
  assert.ok(text.includes("Latest from earnings filings"));
  assert.ok(text.includes(PAGE_COPY.home.disclosuresRead) && text.includes(PAGE_COPY.home.disclosuresLimit));
  assert.ok(text.indexOf("Waymo · October 27, 2026") < text.indexOf("Pony.ai · August 12, 2026"), "newest first, each with who it is about and its date");
  assert.ok(text.includes("Waymo is now serving more than 925,000 paid rides each week.") && text.includes("Sundar Pichai"));
  // The quote is drawn by the earnings pages' own component: a blockquote, with its figure chip.
  assert.equal((html.match(/<blockquote/g) ?? []).length, 2);
  assert.ok(text.includes("925,000"));
  // Each links to its document's page here, and the section links to all of them.
  assert.ok(html.includes('href="/earnings/alphabet-q3"') && html.includes('href="/earnings/pony-q2"') && html.includes('href="/earnings"'));
  assert.ok(text.includes("Alphabet, ") && text.includes("Q3 2026"));
  // Nothing to show, nothing drawn: no empty heading.
  assert.equal(renderToStaticMarkup(createElement(LatestDisclosures, { items: [] })), "");
});

test("5. the changes section: the changelog's own line with its day, a folded line for a run of cities, and a way to the rest", () => {
  const items = latestChanges(DAYS, true);
  const html = renderToStaticMarkup(createElement(LatestChanges, { items, more: 2 }));
  // Spans sit side by side in the markup; read as text, a space falls before the comma and the colon.
  const read = (h: string) => visibleText(h).replace(/\s+/g, " ").replace(/ ([,:])/g, "$1");
  const text = read(html);
  // The line under the heading, which said what the changelog holds, was removed (the owner, 2026-12-29, lane 70d).
  assert.ok(text.includes("Latest changes") && !text.includes("The newest lines of the changelog"));
  assert.ok(text.includes("Update · Dec 28, 2026") && text.includes("New · Dec 27, 2026"));
  assert.ok(text.includes("Waymo, Rides per week: 500,000 to 925,000 · as of Dec 14, 2026 · company · source"), text);
  assert.equal((html.match(/<li/g) ?? []).length, 5);
  // A source opens in a new tab, like every link that leaves the site.
  assert.match(html, /<a href="https:\/\/waymo\.com\/blog\/x" target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.ok(html.includes('href="/changelog"') && text.includes("The full changelog, with 2 more"));
  assert.ok(!read(renderToStaticMarkup(createElement(LatestChanges, { items, more: null }))).includes("changelog, with"));
  assert.equal(renderToStaticMarkup(createElement(LatestChanges, { items: [], more: 0 })), "");
  // The busy day: one line for the fourteen, naming three and counting the rest.
  const busy = latestChanges(BUSY, true);
  const busyHtml = renderToStaticMarkup(createElement(LatestChanges, { items: busy, more: moreChanges(BUSY, true, busy) }));
  const busyText = read(busyHtml);
  assert.ok(busyText.includes("New · Dec 28, 2026 Waymo, 14 cities: announced · Baltimore, Boston, Charlotte and 11 more · as of Dec 28, 2026 · company · source"), busyText);
  assert.ok(busyText.includes("Waymo, Las Vegas: status: waitlist to public"), "a single city keeps the changelog's own line");
  assert.equal((busyHtml.match(/<li/g) ?? []).length, 5);
  assert.match(busyHtml, /<a href="https:\/\/waymo\.com\/rides\/" target="_blank" rel="noopener noreferrer"/);
  assert.ok(busyText.includes("The full changelog, with 1 more"));
  // The changelog page still draws its lines with no date beside the kind.
  const body = readFileSync("components/changelog/ChangelogBody.tsx", "utf8");
  assert.ok(body.includes("export function Change({ entry, date }") && body.includes("<Change key={"));
});

test("6. the new wording follows the voice rules, and the sections pass the live site's own page rules", () => {
  for (const key of ["disclosuresRead", "disclosuresLimit", "download", "disclosuresAll"] as const) assert.deepEqual(voiceProblems(PAGE_COPY.home[key], "line"), [], key);
  for (const key of ["disclosuresHeading", "changesHeading"] as const) assert.deepEqual(voiceProblems(PAGE_COPY.home[key], "heading"), [], key);
  const html = `<html><body><main>${renderToStaticMarkup(createElement(LatestDisclosures, { items: DISCLOSURES }))}${renderToStaticMarkup(createElement(LatestChanges, { items: latestChanges(DAYS, true), more: 2 }))}</main></body></html>`;
  const errors = checkPage("/", 200, html).filter((f) => f.kind === "error");
  assert.deepEqual(errors, [], JSON.stringify(errors));
});

test("7. the homepage loads both from pages that already exist, apart from the scoreboard, and offers the table as files", () => {
  const latest = readFileSync("components/home/HomeLatest.tsx", "utf8");
  assert.ok(latest.includes("await Promise.all([getEarningsTimeline(), getChangelog()])"));
  assert.ok(latest.includes("latestDisclosures(timeline)") && latest.includes("latestChanges(days, complete)"));
  assert.ok(latest.includes("const complete = changelog.rows.length < CHANGELOG_LIMIT;"));
  // A failed read is not swallowed: a list never goes missing without a word.
  assert.ok(!/\.catch\(/.test(latest));
  // Disclosures first, then changes, under the scoreboard.
  assert.ok(latest.indexOf("<LatestDisclosures items={disclosures} />") < latest.indexOf("<LatestChanges items={changes}"));
  const page = readFileSync("app/page.tsx", "utf8");
  assert.ok(page.indexOf("<WhoIsAhead />") > 0 && page.indexOf("<WhoIsAhead />") < page.indexOf("<HomeLatest />"));
  // The scoreboard itself still reads every figure change in its window and never the capped list
  // (the rule test-changelog.ts holds it to), which is why the lists are a component of their own.
  const board = readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8");
  assert.ok(board.includes("getFigureChangesSince(") && !board.includes("getChangelog(") && !board.includes("HomeLatest"));
  assert.ok(board.includes('<a href="/data/scoreboard.csv"') && board.includes('<a href="/data/scoreboard.json"') && board.includes("{PAGE_COPY.home.download}"));
  // Neither list is a new source of facts: the selectors make no query of their own.
  const lib = readFileSync("lib/home-latest.ts", "utf8");
  assert.ok(!lib.includes("supabase") && !lib.includes("fetch("));
});

test("8. one sentence is shown once: a clause is dropped where a longer quote of the same document contains it", () => {
  // 2026-12-31: Pony.ai's Q3 filing held "… third quarter, accounting for approximately 40% ... 2,768 vehicles ..." and the full sentence, both approved, both carrying 2,768.
  const full = "Robotaxi services revenues grew by 165.4% year-over-year in the third quarter, accounting for approximately 40% of total revenues. Our Robotaxi fleet reached 2,768 vehicles as of September 30, 2026.";
  const clause = "third quarter, accounting for approximately 40% of total revenues. Our Robotaxi  fleet reached 2,768 vehicles as of September 30, 2026.";
  const got = latestDisclosures([event("doc", "2026-11-18", [mention("clause", { quoteText: clause, promoted: true }), mention("full", { quoteText: full, promoted: true }), mention("other", { quoteText: "The fleet in Shenzhen reached 1,000 vehicles." })])]);
  assert.deepEqual(got.map((d) => d.mention.id), ["full", "other"]);
  // Two different sentences are both kept, and a clause in another document is not compared.
  const apart = latestDisclosures([event("a", "2026-11-18", [mention("clause", { quoteText: clause })]), event("b", "2026-11-17", [mention("full", { quoteText: full })])]);
  assert.deepEqual(apart.map((d) => d.mention.id), ["clause", "full"]);
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall home latest tests passed");
