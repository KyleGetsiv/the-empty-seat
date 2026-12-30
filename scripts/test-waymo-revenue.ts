// The Waymo revenue build: what it stands on, its arithmetic, how its
// numbers are marked, and that it stays apart from the record. No database.
// Run: npx tsx scripts/test-waymo-revenue.ts
// Plan: plans/lane-43-maps-and-financials.md (43d).

import { strict as assert } from "assert";
import { existsSync, readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RevenueBuild } from "@/components/waymo/RevenueBuild";
import { START_PAGES, dataFileFindings, isDataFile, visibleText } from "@/lib/checks/live-site";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { METHODOLOGY_VERSIONS, currentMethodologyVersion } from "@/lib/methodology-versions";
import { PAGE_COPY } from "@/lib/page-copy";
import { STATIC_ROUTES } from "@/lib/site-map";
import { voiceProblems } from "@/lib/voice";
import {
  CSV_HEADER, DEFAULT_FARE, FARE_REASON_SOURCE, REVENUE_BUILD_FILE, FARE_MAX, FARE_MIN, buildQuarters, buildYears, dayNumber, paceOn, quarterLabel, notAllPaidNote, readFare, revenueCsv, fareCell, modelMillions, modelThousands, monthDay, statedDate, statedThousands, statementColumns, revenueTakeaway, ridesBetween, runRate,
  shortDay, showDollars, showFare, showRides, usableDisclosures, yearLabel, type RideDisclosure, type RideRow,
} from "@/lib/waymo-revenue";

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

const row = (as_of: string, value: number, over: Partial<RideRow> = {}): RideRow => ({
  value, as_of, attribution: "company", source_tier: "company_disclosed", stated_by: "Waymo blog", notes: null, source: { url: `https://waymo.com/blog/${as_of}`, publisher: "Waymo" }, ...over,
});
const point = (asOf: string, weeklyRides: number): RideDisclosure => ({ asOf, weeklyRides, statedBy: "Waymo blog", sourceUrl: `https://waymo.com/blog/${asOf}`, publisher: "Waymo" });
const close = (a: number, b: number, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

// The disclosures as they stood in the seed file, plus the latest on the scoreboard.
const SERIES = [
  point("2023-08-11", 10_000), point("2024-06-25", 50_000), point("2024-08-20", 100_000), point("2024-10-29", 150_000), point("2025-02-26", 200_000),
  point("2025-04-24", 250_000), point("2026-02-02", 400_000), point("2026-03-26", 500_000), point("2026-12-22", 925_000),
];

test("1. the build stands only on counts the company stated, each with a source on file", () => {
  const { used, excluded } = usableDisclosures([
    row("2025-04-24", 250_000),
    row("2023-08-11", 10_000),
    row("2025-12-08", 450_000, { attribution: "investor", source_tier: "press_reported", stated_by: "Tiger Global Management investor letter, reported by CNBC" }),
    row("2026-01-10", 420_000, { attribution: "media", source_tier: "press_reported" }),
    // Marked as the company's, filed under a press tier: not used.
    row("2026-01-20", 430_000, { source_tier: "press_reported" }),
    row("2026-02-02", 400_000, { source: null }),
    row("2026-02-03", 400_000, { source: { url: "http://waymo.com/not-https", publisher: "Waymo" } }),
    row("2026-03-01", 0),
    row("soon", 500_000),
  ]);
  assert.deepEqual(used.map((d) => [d.asOf, d.weeklyRides]), [["2023-08-11", 10_000], ["2025-04-24", 250_000]], "oldest first");
  assert.deepEqual(used[0], { asOf: "2023-08-11", weeklyRides: 10_000, statedBy: "Waymo blog", sourceUrl: "https://waymo.com/blog/2023-08-11", publisher: "Waymo" });
  const why = Object.fromEntries(excluded.map((e) => [e.asOf, e.why]));
  assert.equal(why["2025-12-08"], "not stated by Waymo or Alphabet");
  assert.equal(why["2026-01-10"], "not stated by Waymo or Alphabet");
  assert.equal(why["2026-01-20"], "the source on file is a press report, not the company's own statement");
  assert.equal(why["2026-02-02"], "no source is on file for it");
  assert.equal(why["2026-02-03"], "no source is on file for it");
  assert.equal(why["2026-03-01"], "the date or the count on file cannot be read");
  assert.equal(why["soon"], "the date or the count on file cannot be read");
  assert.equal(used.length + excluded.length, 9, "every row is either used or named as not used");
  // The read is by company, so no other operator's count can enter.
  const read = readFileSync("lib/waymo-revenue-data.ts", "utf8");
  assert.ok(read.includes('.eq("slug", "waymo")') && read.includes('.eq("company_id", company.data.id)') && read.includes('.eq("metric", "weekly_rides")'));
});

test("1b. a count whose note says the rides were not all paid is not used, and is listed with the note", () => {
  const SEED = "Stated as rides to members of the public across SF and Phoenix; SF rides were not yet charged at disclosure date, so not fully paid rides.";
  assert.equal(notAllPaidNote(SEED), SEED);
  assert.equal(notAllPaidNote("  Rides in the new city were not charged.  "), "Rides in the new city were not charged.");
  assert.equal(notAllPaidNote("Some of these were not all paid."), "Some of these were not all paid.");
  // A note about something else decides nothing and is never shown.
  for (const other of [null, "", "Paid rides across LA, SF, Phoenix; excluded Austin (then unpaid testing).", "500,000 paid rides weekly across 10 US cities. Latest official figure as of 2026-08-15.", "Over a quarter million paid passenger trips per week."]) assert.equal(notAllPaidNote(other), null, String(other));
  const { used, excluded } = usableDisclosures([row("2023-08-11", 10_000, { notes: SEED }), row("2024-06-25", 50_000, { notes: "Paid rider-only public trips." }), row("2024-08-20", 100_000), row("2025-12-08", 450_000, { attribution: "investor", notes: "Third-party investor figure." })]);
  assert.deepEqual(used.map((d) => d.asOf), ["2024-06-25", "2024-08-20"]);
  assert.deepEqual(excluded.map((e) => [e.asOf, e.why, e.note]), [
    ["2023-08-11", "its note on file says the rides counted were not all paid", SEED],
    ["2025-12-08", "not stated by Waymo or Alphabet", null],
  ]);
  // So the build starts at the first count of paid rides, and puts no fare on the earlier one.
  const quarters = buildQuarters(used);
  assert.equal(quarters[0].from, "2024-06-25");
  assert.ok(!revenueCsv(quarters, 20).includes("2023"));
  // The page lists it with the note, and says so in the method.
  const page = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  // The paragraph that explained this ("How to read it") was removed at the owner's instruction (2026-12-29, lane 70a).
  // The count is still listed under Not used with its note, which is what this test is about.
  assert.ok(page.includes("Note on file: {d.note}") && !page.includes("How to read it") && page.includes("{COPY.footnote}"));
});

test("2. the pace between two disclosures is the straight line between them, and nothing outside them", () => {
  const two = [point("2026-01-01", 100_000), point("2026-03-12", 200_000)];
  assert.equal(paceOn(dayNumber("2026-01-01"), two), 100_000);
  assert.equal(paceOn(dayNumber("2026-03-12"), two), 200_000);
  assert.equal(paceOn(dayNumber("2026-02-05"), two), 150_000, "halfway is halfway");
  assert.equal(paceOn(dayNumber("2025-12-31"), two), null, "nothing before the first disclosure");
  assert.equal(paceOn(dayNumber("2026-03-13"), two), null, "nothing after the last");
  // A count that fell is followed down, not smoothed over.
  const dip = [point("2026-01-01", 400_000), point("2026-01-11", 300_000), point("2026-01-21", 500_000)];
  assert.equal(paceOn(dayNumber("2026-01-06"), dip), 350_000);
  assert.equal(paceOn(dayNumber("2026-01-16"), dip), 400_000);
  assert.equal(paceOn(dayNumber("2026-01-01"), []), null);
});

test("3. rides over a span are the area under the line", () => {
  // A level pace: 70,000 a week for 14 days is 140,000 rides.
  const level = [point("2026-01-01", 70_000), point("2026-12-31", 70_000)];
  close(ridesBetween(dayNumber("2026-03-01"), dayNumber("2026-03-15"), level), 140_000);
  // A rising pace: 100,000 to 200,000 over 70 days averages 150,000 for ten weeks.
  const rising = [point("2026-01-01", 100_000), point("2026-03-12", 200_000)];
  close(ridesBetween(dayNumber("2026-01-01"), dayNumber("2026-03-12"), rising), 1_500_000);
  // Splitting a span changes nothing: the parts add up to the whole.
  const a = dayNumber("2023-08-11"), b = dayNumber("2025-01-17"), c = dayNumber("2026-12-22");
  close(ridesBetween(a, b, SERIES) + ridesBetween(b, c, SERIES), ridesBetween(a, c, SERIES));
  assert.equal(ridesBetween(c, a, SERIES), 0);
  assert.equal(ridesBetween(a, c, [SERIES[0]]), 0, "one disclosure is not a line");
});

test("4. a level year gives quarters that are the pace times their weeks, each whole", () => {
  const quarters = buildQuarters([point("2025-01-01", 91_000), point("2026-01-01", 91_000)]);
  assert.deepEqual(quarters.map((q) => [q.key, q.from, q.to, q.days, q.whole]), [
    ["2025-Q1", "2025-01-01", "2025-03-31", 90, true],
    ["2025-Q2", "2025-04-01", "2025-06-30", 91, true],
    ["2025-Q3", "2025-07-01", "2025-09-30", 92, true],
    ["2025-Q4", "2025-10-01", "2025-12-31", 92, true],
  ]);
  for (const q of quarters) {
    close(q.rides, 13_000 * q.days);
    close(q.averageWeeklyRides, 91_000);
  }
  const [year] = buildYears(quarters);
  assert.deepEqual([year.year, year.whole, yearLabel(year)], [2025, true, "2025"]);
  close(year.rides, 13_000 * 365);
  assert.deepEqual(quarters.map(quarterLabel), ["Q1 2025", "Q2 2025", "Q3 2025", "Q4 2025"]);
  // A leap year's first quarter has 91 days.
  assert.equal(buildQuarters([point("2024-01-01", 7_000), point("2024-04-01", 7_000)])[0].days, 91);
});

test("5. nothing is modelled before the first disclosure or after the latest, so the edges are part quarters and say so", () => {
  const quarters = buildQuarters(SERIES);
  assert.equal(quarters[0].key, "2023-Q3");
  assert.equal(quarters[quarters.length - 1].key, "2026-Q4");
  assert.equal(quarters.length, 14);
  assert.deepEqual([quarters[0].from, quarters[0].whole, quarterLabel(quarters[0])], ["2023-08-11", false, "Q3 2023, from Aug 11"]);
  const last = quarters[quarters.length - 1];
  assert.deepEqual([last.to, last.whole, quarterLabel(last)], ["2026-12-22", false, "Q4 2026, to Dec 22"]);
  assert.ok(quarters.slice(1, -1).every((q) => q.whole));
  // Every modelled ride is inside the disclosed span: the quarters add up to it exactly.
  close(quarters.reduce((sum, q) => sum + q.rides, 0), ridesBetween(dayNumber("2023-08-11"), dayNumber("2026-12-22"), SERIES));
  // Each disclosure sits in the quarter it is dated in, and none is lost.
  assert.deepEqual(quarters.find((q) => q.key === "2026-Q1")!.disclosed.map((d) => d.weeklyRides), [400_000, 500_000]);
  assert.equal(quarters.reduce((n, q) => n + q.disclosed.length, 0), SERIES.length);
  // A quarter's average sits between the lowest and highest pace the line takes in it.
  const q2 = quarters.find((q) => q.key === "2026-Q2")!;
  assert.ok(q2.averageWeeklyRides > 500_000 && q2.averageWeeklyRides < 925_000);
  // The years: two whole, two part, labelled.
  assert.deepEqual(buildYears(quarters).map((y) => [yearLabel(y), y.whole]), [["2023, from Aug 11", false], ["2024", true], ["2025", true], ["2026, to Dec 22", false]]);
  // Fewer than two disclosures, or two on one day: no line, no build.
  assert.deepEqual(buildQuarters([]), []);
  assert.deepEqual(buildQuarters([SERIES[0]]), []);
  // A latest disclosure dated on a quarter's first day: no row for that
  // quarter, and the count is still listed, in the last row, with its date.
  const onTheFirst = buildQuarters([point("2026-04-10", 70_000), point("2026-10-01", 140_000)]);
  assert.deepEqual(onTheFirst.map((q) => [q.key, q.whole, q.disclosed.map((d) => d.asOf)]), [["2026-Q2", false, ["2026-04-10"]], ["2026-Q3", true, ["2026-10-01"]]]);
  // Two counts on one day do not break the line or the totals.
  const twice = buildQuarters([point("2026-01-01", 70_000), point("2026-02-01", 70_000), point("2026-02-01", 140_000), point("2026-04-01", 140_000)]);
  close(twice[0].rides, 10_000 * 31 + 20_000 * 59);
  assert.equal(twice[0].disclosed.length + (twice[1]?.disclosed.length ?? 0), 4);
  // Both edges inside one quarter.
  const [only] = buildQuarters([point("2026-04-10", 70_000), point("2026-05-22", 70_000)]);
  assert.equal(quarterLabel(only), "Q2 2026, Apr 10 to May 22");
  close(only.rides, 70_000 * 6);
});

test("6. the fare is read strictly, and a fare that cannot be used says why", () => {
  assert.deepEqual(readFare("20"), { fare: 20 });
  assert.deepEqual(readFare(" $17.50 "), { fare: 17.5 });
  assert.deepEqual(readFare(String(FARE_MIN)), { fare: FARE_MIN });
  assert.deepEqual(readFare(String(FARE_MAX)), { fare: FARE_MAX });
  for (const bad of ["", "  ", "abc", "-5", "1e3", "20.123", "0", "0.5", "201", "20,000", "NaN"]) assert.ok("problem" in readFare(bad), bad);
  assert.equal((readFare("") as { problem: string }).problem, "Enter a fare in dollars.");
  assert.equal((readFare("500") as { problem: string }).problem, "Enter a fare from $1 to $200.");
  for (const bad of ["", "abc", "500"]) assert.deepEqual(voiceProblems((readFare(bad) as { problem: string }).problem, "line"), []);
  assert.equal(DEFAULT_FARE, 20, "the owner's choice of 2026-12-28");
});

test("7. model values are rounded where they are shown", () => {
  assert.equal(showRides(96_142), "96,000");
  assert.equal(showRides(999_499), "999,000");
  assert.equal(showRides(999_500), "1.0M");
  assert.equal(showRides(10_086_000), "10.1M");
  assert.equal(showRides(132_400_000), "132M");
  assert.equal(showDollars(950_400), "$950K");
  assert.equal(showDollars(1_922_840), "$1.9M");
  assert.equal(showDollars(99_949_999), "$99.9M");
  assert.equal(showDollars(201_720_000), "$202M");
  assert.equal(showDollars(962_000_000), "$962M");
  assert.equal(showDollars(1_203_000_000), "$1.20B");
  assert.equal(showFare(20), "$20");
  assert.equal(showFare(17.5), "$17.50");
  assert.equal(shortDay("2026-12-22"), "Dec 22, 2026");
});

test("8. the opening sentences are one disclosed number, one assumption and one multiplication", () => {
  const latest = SERIES[SERIES.length - 1];
  assert.equal(runRate(latest, 20), 925_000 * 52 * 20);
  assert.equal(revenueTakeaway(latest, 20), "At $20 a ride, Waymo's latest disclosed pace of 925,000 paid rides a week comes to $962M a year. Waymo discloses rides and no fare, so every dollar figure on this page is a model.");
  assert.ok(revenueTakeaway(latest, 15).startsWith("At $15 a ride, Waymo's latest disclosed pace of 925,000 paid rides a week comes to $722M a year."));
  assert.equal(revenueTakeaway(null, 20), "Waymo has disclosed no weekly count of paid rides that is on file here, so there is nothing to build from.");
  for (const fare of [1, 15, 20, 17.5, 200]) assert.deepEqual(voiceProblems(revenueTakeaway(latest, fare), "takeaway"), [], String(fare));
  assert.deepEqual(voiceProblems(revenueTakeaway(null, 20), "takeaway"), []);
});

const render = () => renderToStaticMarkup(createElement(RevenueBuild, { quarters: buildQuarters(SERIES), years: buildYears(buildQuarters(SERIES)), latest: SERIES[SERIES.length - 1] }));

test("9. the build is laid out as a statement: a column for each period, a row for each line", () => {
  const quarters = buildQuarters(SERIES);
  const years = buildYears(quarters);
  const columns = statementColumns(quarters, years);
  // Oldest on the left, and each year's total straight after its last quarter.
  assert.deepEqual(columns.map((c) => c.key), [
    "2023-Q3", "2023-Q4", "2023", "2024-Q1", "2024-Q2", "2024-Q3", "2024-Q4", "2024", "2025-Q1", "2025-Q2", "2025-Q3", "2025-Q4", "2025", "2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4", "2026",
  ]);
  assert.deepEqual(columns.filter((c) => c.kind === "year").map((c) => [c.head, c.note]), [["2023", "from Aug 11"], ["2024", null], ["2025", null], ["2026", "to Dec 22"]]);
  assert.deepEqual([columns[0].head, columns[0].note], ["Q3 2023", "from Aug 11"]);
  assert.deepEqual([columns[16].head, columns[16].note], ["Q4 2026", "to Dec 22"]);
  assert.deepEqual([columns[3].head, columns[3].note], ["Q1 2024", null]);
  // A year's column is the sum of its quarters, and its pace is its rides over its own days.
  for (const y of years) {
    const col = columns.find((c) => c.key === String(y.year))!;
    close(col.rides, quarters.filter((q) => q.year === y.year).reduce((sum, q) => sum + q.rides, 0));
    close(col.averageWeeklyRides, y.rides / (y.days / 7));
  }
  assert.equal(years.find((y) => y.year === 2025)!.days, 365);
  assert.equal(years.find((y) => y.year === 2024)!.days, 366);
  // The stated counts sit in their quarters. A year's column repeats none of them.
  assert.ok(columns.filter((c) => c.kind === "year").every((c) => c.disclosed.length === 0));
  assert.equal(columns.reduce((n, c) => n + c.disclosed.length, 0), SERIES.length);
  assert.deepEqual(statementColumns([], []), []);
  // One unit down a row: rides in thousands, dollars in millions.
  assert.equal(modelThousands(10_082_400), "10,082");
  assert.equal(modelThousands(53_499), "53");
  assert.equal(statedThousands(925_000), "925");
  assert.equal(statedThousands(925_400), "925.4");
  assert.equal(modelMillions(903_000), "0.9");
  assert.equal(modelMillions(201_640_000), "201.6");
  assert.equal(modelMillions(1_203_000_000), "1,203.0");
  assert.equal(fareCell(20), "$20.00");
  assert.equal(fareCell(17.5), "$17.50");
  assert.equal(monthDay("2026-12-22"), "Dec 22");
  // A count's date drops the year its column already gives, and keeps a year that differs.
  assert.equal(statedDate("2026-12-22", 2026), "Dec 22");
  assert.equal(statedDate("2026-01-01", 2025), "Jan 1, 2026");
  // The case that needs it: the latest count is dated January 1, so it sits in the fourth quarter of the year before.
  const newYear = statementColumns(buildQuarters([point("2025-01-01", 70_000), point("2026-01-01", 140_000)]), buildYears(buildQuarters([point("2025-01-01", 70_000), point("2026-01-01", 140_000)])));
  const q4 = newYear.find((c) => c.key === "2025-Q4")!;
  assert.deepEqual(q4.disclosed.map((d) => statedDate(d.asOf, q4.year)), ["Jan 1, 2026"]);
  const q1 = newYear.find((c) => c.key === "2025-Q1")!;
  assert.deepEqual(q1.disclosed.map((d) => statedDate(d.asOf, q1.year)), ["Jan 1"]);
  const drawn = visibleText(renderToStaticMarkup(createElement(RevenueBuild, { quarters: buildQuarters([point("2025-01-01", 70_000), point("2026-01-01", 140_000)]), years: buildYears(buildQuarters([point("2025-01-01", 70_000), point("2026-01-01", 140_000)])), latest: point("2026-01-01", 140_000) })));
  assert.ok(drawn.includes("Jan 1, 2026"));
});

test("9b. the statement is in the HTML as text at the default fare, with each kind of number marked", () => {
  const html = render();
  const text = visibleText(html).replace(/\s+/g, " ");
  const columns = statementColumns(buildQuarters(SERIES), buildYears(buildQuarters(SERIES)));
  assert.ok(text.includes("At $20 a ride, Waymo's latest disclosed pace of 925,000 paid rides a week comes to $962M a year."));
  // One table. Periods are its columns, oldest first; the build's lines are its rows, in the order of the arithmetic.
  assert.equal((html.match(/<table/g) ?? []).length, 1);
  assert.equal((html.match(/<th scope="col"/g) ?? []).length, columns.length + 1);
  assert.equal((html.match(/<th scope="row"/g) ?? []).length, 5);
  assert.equal((html.match(/<td/g) ?? []).length, 5 * columns.length);
  assert.ok(text.indexOf("Q3 2023") < text.indexOf("Q4 2023") && text.indexOf("Q4 2023") < text.indexOf("Q1 2026") && text.indexOf("Q1 2026") < text.indexOf("Q4 2026"));
  const rows = ["Weekly paid rides, stated", "Weekly paid rides, average", "Paid rides model", "Fare per paid ride assumption", "Revenue model"];
  for (const [i, label] of rows.entries()) {
    assert.ok(text.includes(label), label);
    if (i > 0) assert.ok(text.indexOf(rows[i - 1]) < text.indexOf(label), `${rows[i - 1]} comes before ${label}`);
  }
  // The units are said once, and a part period says so under its heading.
  assert.ok(text.includes(PAGE_COPY.waymoFinancials.units) && text.includes(PAGE_COPY.waymoFinancials.scrollHint));
  assert.ok(text.includes("from Aug 11") && text.includes("to Dec 22"));
  // Values seen on the live page at $20: Q4 2026 and the years 2025 and 2026, in millions; rides in thousands.
  for (const want of ["201.6", "294.7", "654.3", "10,082", "14,735", "32,717", "861", "$20.00"]) assert.ok(text.includes(want), want);
  // A stated count is a link to its source, opening in a new tab, with its date under it.
  assert.match(html, /<a href="https:\/\/waymo\.com\/blog\/2026-12-22" target="_blank" rel="noopener noreferrer"[^>]*>925<span[^>]*>Dec 22<\/span><\/a>/);
  // Every line says what kind of number it holds.
  assert.equal((html.match(/>model<\/span>/g) ?? []).length, 3);
  assert.equal((html.match(/>assumption<\/span>/g) ?? []).length, 1);
  assert.equal((html.match(/>disclosed, with its date<\/span>/g) ?? []).length, 1);
  assert.ok(text.includes("Fare per paid ride, in dollars (assumption)"));
  // The line names stay in view while the periods scroll, and the table opens at its latest period.
  assert.equal((html.match(/<th scope="row" class="sticky left-0/g) ?? []).length, 5);
  const src = readFileSync("components/waymo/RevenueBuild.tsx", "utf8");
  assert.ok(src.includes("region.scrollLeft = region.scrollWidth") && src.includes('fitsFrom="never"'));
  // The fare is an input a reader can type in, labelled, with its note and its error line.
  assert.match(html, /<label for="fare"/);
  assert.match(html, /<input[^>]*id="fare"/);
  assert.ok(html.includes('aria-describedby="fare-note fare-problem"') && html.includes('id="fare-problem"') && html.includes('aria-live="polite"'));
  assert.ok(text.includes(PAGE_COPY.waymoFinancials.fareNote));
  // The one outside number in the note links to where it was reported
  // (lane 56), and the build itself never reads it.
  assert.ok(PAGE_COPY.waymoFinancials.fareNote.includes("Obi measured") && PAGE_COPY.waymoFinancials.fareNote.includes(`$${DEFAULT_FARE} is this site's assumption`));
  // The only dollar figure in the note is the site's own assumption. An
  // outside number would need a source row, an as-of date and a tier
  // (Codex review, pull request 168).
  assert.deepEqual(PAGE_COPY.waymoFinancials.fareNote.match(/\$[\d.,]+/g), [`$${DEFAULT_FARE}`]);
  assert.ok(src.includes(`<a href="${FARE_REASON_SOURCE.url}" target="_blank" rel="noopener noreferrer"`));
  assert.ok(html.includes(FARE_REASON_SOURCE.url) && text.includes(PAGE_COPY.waymoFinancials.fareSource));
  assert.equal((readFileSync("lib/waymo-revenue.ts", "utf8").match(/FARE_REASON_SOURCE/g) ?? []).length, 1, "the source is recorded, and no function reads it");
  // A model value is never bold. The one heavier weight is on the word "Revenue", a label.
  assert.ok(!/font-bold|font-semibold/.test(src));
  assert.equal((src.match(/font-medium/g) ?? []).length, 2, "the fare box's label and the Revenue line's label");
  assert.ok(src.includes("font-medium`}>\n                      Revenue <span"));
  // A fare that cannot be used leaves the table on the last one that could.
  assert.ok(src.includes('if ("problem" in read) {') && src.indexOf("setProblem(read.problem);\n      return;") < src.indexOf("setFare(read.fare);"));
  // With nothing to build from, the page says so and draws no table.
  const emptyHtml = renderToStaticMarkup(createElement(RevenueBuild, { quarters: [], years: [], latest: null }));
  assert.ok(visibleText(emptyHtml).includes("there is nothing to build from") && !emptyHtml.includes("<table"));
});

test("10. the download names what is a model and what is an assumption in its columns", () => {
  const csv = revenueCsv(buildQuarters(SERIES), 20);
  const lines = csv.trimEnd().split("\n");
  assert.equal(lines[0], "quarter,covered_from,covered_to,whole_quarter,paid_rides_model,average_weekly_paid_rides_model,fare_usd_assumption,revenue_usd_model,disclosed_in_quarter");
  assert.equal(lines.length, 15);
  assert.ok(CSV_HEADER.filter((h) => /rides|revenue/.test(h)).every((h) => h.endsWith("_model")));
  const first = lines[1].split(",");
  assert.deepEqual(first.slice(0, 4), ["Q3 2023", "2023-08-11", "2023-09-30", "no"]);
  assert.equal(Number(first[7]), Number(first[4]) * 20, "revenue is rides times the fare, on the rounded rides shown");
  assert.ok(lines[1].endsWith("2023-08-11: 10000 paid rides a week (https://waymo.com/blog/2023-08-11)"));
  // A quarter with two disclosures quotes the cell, since it holds a semicolon list with no comma issue either way.
  assert.ok(lines.find((l) => l.startsWith("Q1 2026"))!.includes("2026-02-02: 400000 paid rides a week (https://waymo.com/blog/2026-02-02); 2026-03-26: 500000"));
  const route = readFileSync("app/(public)/waymo/financials/revenue-build.csv/route.ts", "utf8");
  assert.ok(route.includes("revenueCsv(quarters, DEFAULT_FARE)") && route.includes("text/csv"));
});

test("10b. the live site check holds the download to the model's rules, not the scoreboard file's", () => {
  const good = revenueCsv(buildQuarters(SERIES), 20);
  assert.ok(isDataFile(REVENUE_BUILD_FILE));
  assert.deepEqual(dataFileFindings(REVENUE_BUILD_FILE, good), [], "the file the build writes passes");
  // At a fare with cents, the file still agrees with itself.
  assert.deepEqual(dataFileFindings(REVENUE_BUILD_FILE, revenueCsv(buildQuarters(SERIES), 17.5)), []);
  // Header only: fewer than two disclosures on file. Honest, not an error.
  assert.deepEqual(dataFileFindings(REVENUE_BUILD_FILE, revenueCsv([], 20)), []);
  const kinds = (body: string) => dataFileFindings(REVENUE_BUILD_FILE, body).map((f) => f.check);
  assert.deepEqual(kinds("<html><body>Application error</body></html>"), ["data file is an error page"]);
  assert.deepEqual(kinds("operator,operator_slug,measure,status\nwaymo,waymo,fleet,figure\n"), ["model file has the wrong header"]);
  const lines = good.trimEnd().split("\n");
  const swap = (n: number, from: string, to: string) => [...lines.slice(0, n), lines[n].replace(from, to), ...lines.slice(n + 1)].join("\n");
  const cells = lines[2].split(",");
  assert.deepEqual(kinds(swap(2, `,${cells[7]},`, `,${Number(cells[7]) + 20},`)), ["model revenue is not rides times the fare"]);
  assert.deepEqual(kinds(swap(2, ",yes,", ",maybe,")), ["a model row does not say whether the quarter is whole"]);
  assert.deepEqual(kinds(swap(2, cells[1], "last autumn")), ["a model row has no readable period"]);
  assert.deepEqual(kinds(swap(2, `,${cells[4]},`, ",0,")), ["a model row holds a value that is not a positive number"]);
  assert.deepEqual(kinds([lines[0], "Q4 2023,2023-10-01"].join("\n")), ["a row has the wrong number of fields"]);
  // The scoreboard file's rules are as they were: the build's file would fail them, and the scoreboard file fails the build's.
  assert.deepEqual(dataFileFindings("/data/scoreboard.csv", good).map((f) => f.check), ["data file has no header row"]);
  const page = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  // The link is written out, so the link test can see it stays on the site; it is the path the check knows.
  assert.ok(page.includes(`<a href="${REVENUE_BUILD_FILE}"`) && existsSync(`app/(public)${REVENUE_BUILD_FILE}/route.ts`));
});

test("11. the model is kept apart from the record", () => {
  // Nothing that builds the scoreboard, the data files, the changelog or the
  // fleet and city pages reads the model.
  for (const f of ["lib/scoreboard.ts", "lib/scoreboard-data.ts", "lib/data-export.ts", "lib/data-export-data.ts", "lib/changelog.ts", "lib/fleet-page.ts", "lib/city-pages.ts", "lib/operators.ts", "lib/takeaways.ts"]) {
    assert.ok(existsSync(f), f);
    assert.ok(!readFileSync(f, "utf8").includes("waymo-revenue"), `${f} reads the model`);
  }
  // The files listed for machines as data are the disclosed figures only.
  const siteMap = readFileSync("lib/site-map.ts", "utf8");
  assert.ok(!/MACHINE_FILES[^;]*revenue-build/.test(siteMap));
  // The page is found, and is described as a model everywhere it is listed.
  const route = STATIC_ROUTES.find((r) => r.path === "/waymo/financials");
  // The owner renamed the page on 2026-12-29, when unit economics joined it (lane 67b); its listing still says which parts are models.
  assert.ok(route && route.title === "Waymo: estimated financials and unit economics" && route.about.startsWith("Three models, each marked as one"));
  assert.ok((START_PAGES as readonly string[]).includes("/waymo/financials"));
  assert.ok(PAGE_COPY.waymoFinancials.description.includes("model"));
  // The rule is written down: the methodology, its version log and the agents' rules.
  // Version 1.1 is the one that brought the first model in; later versions sit above it (test-waymo-utilization holds the current one).
  const v11 = METHODOLOGY_VERSIONS.findIndex((v) => v.version === "1.1");
  assert.ok(v11 >= 0 && METHODOLOGY_VERSIONS[v11].changes[0].includes("Waymo revenue build") && METHODOLOGY_VERSIONS[v11 + 1].version === "1.0");
  assert.ok(Number(currentMethodologyVersion().version) >= 1.1);
  assert.ok(COPY_DRAFTS.methodology_body.includes("## Models") && COPY_DRAFTS.methodology_body.includes("[Waymo estimated financials](/waymo/financials)") && COPY_DRAFTS.methodology_body.includes("The first is the revenue build."));
  assert.ok(COPY_DRAFTS.methodology_body.includes("Nothing is estimated to fill it."), "an empty scoreboard cell is still never filled");
  assert.ok(readFileSync("AGENTS.md", "utf8").includes("**A model is marked as a model.**"));
  // The Waymo page links to it, and the page links back.
  assert.ok(readFileSync("components/sections/NationalTrajectory.tsx", "utf8").includes('phrase="financials page" href="/waymo/financials"'));
  assert.ok(PAGE_COPY.waymoFinancials.fromWaymo.includes("financials page"));
  const page = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  assert.ok(page.includes('<Link href="/waymo"') && page.includes("build.excluded.map") && page.includes("build.used.map"));
  // By the owner's answer, no figure from Alphabet's segment table and no cost.
  assert.ok(!/Other Bets|operating loss|margin/i.test(readFileSync("lib/waymo-revenue.ts", "utf8") + page + readFileSync("components/waymo/RevenueBuild.tsx", "utf8")));
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall waymo revenue tests passed");
