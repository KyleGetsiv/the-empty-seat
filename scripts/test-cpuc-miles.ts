// California miles with and without a passenger: which quarters can be shown,
// the arithmetic, how filed and derived lines are marked, and that the
// derived figures stay out of the record. No database.
// Run: npx tsx scripts/test-cpuc-miles.ts
// Plan: plans/lane-50-utilization.md (50c).

import { strict as assert } from "assert";
import { existsSync, readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MilesSplit } from "@/components/cpuc/MilesSplit";
import { visibleText } from "@/lib/checks/live-site";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { PASSENGER_STEP, SUM_TOLERANCE, milesQuarters, milesTakeaway, passengerStepLine, passengerSteps, quarterName, showCount, showMilesPerTrip, showPassengersPerTrip, shownTotal, totalGaps, wholeShares, type MilesRow } from "@/lib/cpuc-miles";
import { quarterTrips } from "@/lib/cpuc-trips";
import { METHODOLOGY_VERSIONS, currentMethodologyVersion } from "@/lib/methodology-versions";
import { PAGE_COPY } from "@/lib/page-copy";
import { aggregateQuarter, parseMonthCsv, splitColumns } from "@/lib/scrapers/cpuc";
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

const close = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const fixture = (name: string) => readFileSync(`lib/scrapers/__fixtures__/${name}`, "utf8");

// A stored row exactly as the scraper would write it from a real filing.
function stored(csv: string, year: number, q: 1 | 2 | 3 | 4, over: Partial<MilesRow> = {}): MilesRow {
  const t = aggregateQuarter(parseMonthCsv(csv), { year, q });
  const start = `${year}-${String(q * 3 - 2).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(year, q * 3, 0)).toISOString().slice(0, 10);
  // Numerics come back from Postgres as strings.
  const cols = Object.fromEntries(Object.entries(splitColumns(t)).map(([k, v]) => [k, v === null ? null : String(v)]));
  return { period_start: start, period_end: end, vehicle_miles_traveled: String(t.totalVmtZev), source: { url: `https://www.cpuc.ca.gov/waymo-deployment-${year}q${q}.zip` }, ...(cols as unknown as Omit<MilesRow, "period_start" | "period_end" | "vehicle_miles_traveled" | "source">), ...over };
}
const WAYMO_Q1 = stored(fixture("cpuc-av-month-driverless-2026q1.csv"), 2026, 1);
const WAYMO_Q2 = stored(fixture("cpuc-av-month-driverless-2026q2.csv"), 2026, 2);
const ZOOX_Q2 = stored(fixture("cpuc-pilot-zoox-driverless-month-level-2026q2.csv"), 2026, 2);

test("1. Waymo's real Q1 2026 filing: the split as filed, and the three figures worked out from it", () => {
  const { quarters, leftOut } = milesQuarters([WAYMO_Q1]);
  assert.equal(leftOut.length, 0);
  const q = quarters[0];
  assert.equal(q.quarter, "Q1 2026");
  assert.equal(q.trips, 3_905_934);
  assert.equal(q.waiting, 7_598_817.87);
  assert.equal(q.toPickup, 3_765_605.39);
  assert.equal(q.withPassenger, 15_025_144.01);
  close(q.total, 26_389_567.27, 1e-9);
  assert.equal(q.passengers, 4_905_478);
  close(q.shareWithPassenger, 15_025_144.01 / 26_389_567.27);
  close(q.shareWithPassenger + q.shareToPickup + q.shareWaiting, 1);
  close(q.milesPerTrip, 15_025_144.01 / 3_905_934);
  close(q.passengersPerTrip as number, 4_905_478 / 3_905_934);
  assert.deepEqual(wholeShares(q), { withPassenger: 57, toPickup: 14, waiting: 29 });
  assert.equal(showMilesPerTrip(q.milesPerTrip), "3.8");
  assert.equal(showPassengersPerTrip(q.passengersPerTrip as number), "1.26");
  assert.equal(q.sourceUrl, "https://www.cpuc.ca.gov/waymo-deployment-2026q1.zip");
});

test("2. quarters come out oldest first, whatever order they are read in; Zoox's pilot filing reads the same way", () => {
  assert.deepEqual(milesQuarters([WAYMO_Q2, WAYMO_Q1]).quarters.map((q) => q.quarter), ["Q1 2026", "Q2 2026"]);
  const z = milesQuarters([ZOOX_Q2]).quarters[0];
  assert.equal(z.trips, 35_684);
  assert.deepEqual(wholeShares(z), { withPassenger: 44, toPickup: 26, waiting: 30 });
  assert.equal(showMilesPerTrip(z.milesPerTrip), "2.2");
  assert.equal(quarterName("2025-10-01"), "Q4 2025");
});

test("3. a quarter that cannot be shown honestly is left out, with the reason", () => {
  const why = (over: Partial<MilesRow>) => {
    const got = milesQuarters([{ ...WAYMO_Q1, ...over }]);
    assert.equal(got.quarters.length, 0);
    return got.leftOut[0].why;
  };
  // Written before the scraper kept the split: nothing on file yet.
  assert.equal(why({ trips_total: null, vmt_period_1: null, vmt_period_2: null, vmt_period_3: null }), "the split is not on file for this quarter");
  // One mileage redacted: a share of two of three would be wrong.
  assert.equal(why({ vmt_period_2: null }), "the filing does not give all three mileages");
  assert.equal(why({ trips_total: null }), "the filing gives no trip count");
  assert.equal(why({ trips_total: "0" }), "the filing gives no trip count");
  assert.equal(why({ source: null }), "no link to the filing is on file");
  assert.equal(why({ source: { url: "http://www.cpuc.ca.gov/x.zip" } }), "no link to the filing is on file");
  assert.equal(why({ vmt_period_1: "0", vmt_period_2: "0", vmt_period_3: "0", vehicle_miles_traveled: null }), "the filing reports no miles");
  // The periods must be the total taken apart.
  assert.equal(why({ vehicle_miles_traveled: "30000000" }), "its three mileages do not add up to the total it files");
  assert.equal(SUM_TOLERANCE, 0.005);
  // Within rounding it is shown; with no filed total there is nothing to check against and it is shown.
  assert.equal(milesQuarters([{ ...WAYMO_Q1, vehicle_miles_traveled: String(26_389_567.27 * 1.004) }]).quarters.length, 1);
  assert.equal(milesQuarters([{ ...WAYMO_Q1, vehicle_miles_traveled: null }]).quarters.length, 1);
  // Passengers missing: the quarter shows, that one line says so.
  assert.equal(milesQuarters([{ ...WAYMO_Q1, passengers_carried: null }]).quarters[0].passengersPerTrip, null);
  // A row that is not a quarter (a month, a year) is not this table's.
  assert.deepEqual(milesQuarters([{ ...WAYMO_Q1, period_end: "2026-01-31" }, { ...WAYMO_Q1, period_end: "2026-12-31" }]), { quarters: [], leftOut: [] });
  assert.deepEqual(milesQuarters([]), { quarters: [], leftOut: [] });
});

test("4. three shares always read as one hundred", () => {
  assert.deepEqual(wholeShares({ shareWithPassenger: 0.545, shareToPickup: 0.225, shareWaiting: 0.23 }), { withPassenger: 54, toPickup: 23, waiting: 23 });
  assert.deepEqual(wholeShares({ shareWithPassenger: 0.334, shareToPickup: 0.333, shareWaiting: 0.333 }), { withPassenger: 34, toPickup: 33, waiting: 33 });
  for (let a = 1; a < 99; a += 7) for (let b = 1; a + b < 100; b += 5) {
    const s = wholeShares({ shareWithPassenger: (a + 0.5) / 101, shareToPickup: (b + 0.5) / 101, shareWaiting: (100 - a - b) / 101 });
    assert.equal(s.withPassenger + s.toPickup + s.waiting, 100, `${a} ${b}`);
  }
});

test("5. the first sentences are computed from the newest quarter and pass the voice rules", () => {
  const w = milesQuarters([WAYMO_Q1, WAYMO_Q2]).quarters;
  assert.equal(milesTakeaway("Waymo", w), "In California in Q2 2026, 59% of Waymo's miles carried a passenger. The other 41% were empty: 26% waiting for a request and 15% on the way to a pickup.");
  assert.equal(milesTakeaway("Zoox", milesQuarters([ZOOX_Q2]).quarters), "In California in Q2 2026, 44% of Zoox's miles carried a passenger. The other 56% were empty: 30% waiting for a request and 26% on the way to a pickup.");
  assert.equal(milesTakeaway("Zoox", []), "No California filing on file here splits Zoox's miles by whether a passenger was on board.");
  for (const t of [milesTakeaway("Waymo", w), milesTakeaway("Zoox", []), milesTakeaway("Waymo", w.slice(0, 1))]) assert.deepEqual(voiceProblems(t, "takeaway"), [], t);
  for (const [key, text] of Object.entries(PAGE_COPY.cpucMiles)) assert.deepEqual(voiceProblems(text, key === "heading" ? "heading" : "line"), [], key);
  assert.equal(showCount(15_025_144.01), "15,025,144");
});

const html = (props: Parameters<typeof MilesSplit>[0]) => renderToStaticMarkup(createElement(MilesSplit, props));

test("6. the section: filed lines add up to a total, derived lines are marked, each quarter links to its filing", () => {
  const { quarters, leftOut } = milesQuarters([WAYMO_Q1, WAYMO_Q2, { ...WAYMO_Q1, period_start: "2026-07-01", period_end: "2026-09-30", trips_total: null, vmt_period_1: null, vmt_period_2: null, vmt_period_3: null }]);
  const out = html({ name: "Waymo", quarters, leftOut, permit: PAGE_COPY.cpucMiles.waymoPermit });
  const text = visibleText(out);
  assert.ok(text.includes("In California in Q2 2026, 59% of Waymo's miles carried a passenger."));
  // Oldest on the left; each heading opens its filing in a new tab.
  assert.ok(out.indexOf(">Q1 2026</a>") < out.indexOf(">Q2 2026</a>") && out.indexOf(">Q1 2026</a>") > 0);
  assert.ok(out.includes('<a href="https://www.cpuc.ca.gov/waymo-deployment-2026q2.zip" target="_blank" rel="noopener noreferrer"'));
  // The filed figures, to the mile.
  for (const n of ["3,905,934", "15,025,144", "3,765,605", "7,598,818", "26,389,567", "4,220,075", "16,579,725"]) assert.ok(out.includes(`>${n}</td>`), n);
  // The shown parts add up to the shown total, give or take the rounding of three numbers.
  assert.ok(Math.abs(15_025_144 + 3_765_605 + 7_598_818 - 26_389_567) <= 2);
  // Every filed line says filed, every worked-out line says derived.
  assert.equal((out.match(/>filed[^<]*<\/span>/g) ?? []).length, 5, "trips, three mileages and the total");
  assert.equal((out.match(/>derived<\/span>/g) ?? []).length, 3);
  assert.ok(/Share with a passenger <span[^>]*>derived<\/span>/.test(out) && out.includes(">57%</td>") && out.includes(">59%</td>"));
  assert.ok(out.includes(">3.8</td>") && out.includes(">1.26</td>") && out.includes(">1.58</td>"));
  // What is not shown is named.
  assert.ok(text.includes("Not shown: Q3 2026: the split is not on file for this quarter."));
  assert.ok(text.includes(PAGE_COPY.cpucMiles.limits) && text.includes(PAGE_COPY.cpucMiles.waymoPermit) && text.includes(PAGE_COPY.cpucMiles.derived));
  const src = readFileSync("components/cpuc/MilesSplit.tsx", "utf8");
  assert.ok(!/font-bold|font-semibold|font-medium|<strong|<b>/.test(src), "nothing in the section is bold");
  // Three quarters or more scroll and say so; one or two fit a phone and carry no hint.
  assert.ok(src.includes('fitsFrom={quarters.length > 2 ? "never" : "always"}'));
});

test("6b. the total shown is the filing's own, and a gap between it and the three mileages is said, not hidden", () => {
  // Seen live on 2026-12-28: Zoox's Q1 2026 mileages add to 121,301 and the filing's total is 121,297, shown in the table above.
  const row = { ...ZOOX_Q2, period_start: "2026-01-01", period_end: "2026-03-31", vmt_period_1: "65968", vmt_period_2: "18078", vmt_period_3: "37255", vehicle_miles_traveled: "121297", trips_total: "23068" };
  const { quarters } = milesQuarters([row, ZOOX_Q2]);
  assert.equal(quarters[0].total, 121_301);
  assert.equal(quarters[0].filedTotal, 121_297);
  assert.equal(shownTotal(quarters[0]), 121_297);
  assert.deepEqual(totalGaps(quarters), [{ quarter: "Q1 2026", parts: 121_301, filed: 121_297 }]);
  const out = html({ name: "Zoox", quarters, leftOut: [], permit: PAGE_COPY.cpucMiles.zooxPermit });
  assert.ok(out.includes(">121,297</td>") && !out.includes(">121,301</td>"));
  assert.ok(visibleText(out).includes("Q1 2026: the three mileages add up to 121,301. The filing gives 121,297 as its total, and that is shown."));
  // Shares still come from the three mileages, which are what they divide.
  assert.ok(Math.abs(quarters[0].shareWithPassenger - 37_255 / 121_301) < 1e-12);
  // No filed total: the sum is shown, marked as added up, and is never called filed (Codex review, pull request 160).
  const bare = milesQuarters([{ ...row, vehicle_miles_traveled: null }]).quarters;
  assert.equal(shownTotal(bare[0]), 121_301);
  assert.deepEqual(totalGaps(bare), []);
  const bareOut = html({ name: "Zoox", quarters: bare, leftOut: [], permit: PAGE_COPY.cpucMiles.zooxPermit });
  assert.ok(/>121,301<span[^>]*>added up<\/span><\/td>/.test(bareOut));
  assert.ok(/Total miles <span[^>]*>filed, or added up where marked<\/span>/.test(bareOut));
  // Every quarter with its own total: the line says filed and no cell is marked.
  assert.ok(/Total miles <span[^>]*>filed<\/span>/.test(out) && !out.includes(">added up<"));
  // Mixed: only the quarter without a filed total carries the mark.
  const mixed = html({ name: "Zoox", quarters: milesQuarters([{ ...row, vehicle_miles_traveled: null }, ZOOX_Q2]).quarters, leftOut: [], permit: PAGE_COPY.cpucMiles.zooxPermit });
  assert.equal((mixed.match(/>added up<\/span>/g) ?? []).length, 1);
  assert.deepEqual(totalGaps(milesQuarters([WAYMO_Q1, WAYMO_Q2, ZOOX_Q2]).quarters), []);
});

test("6c. a quarter's trips are the count as filed wherever the site shows them", () => {
  assert.equal(quarterTrips({ trips_total: "35684", rides_per_week: 2744 }), 35_684);
  assert.equal(quarterTrips({ trips_total: 0, rides_per_week: 0 }), 0);
  // A row not read since migration 0025: the old arithmetic, which can be up to twelve short.
  assert.equal(quarterTrips({ trips_total: null, rides_per_week: 2744 }), 35_672);
  assert.equal(quarterTrips({ rides_per_week: 2744 }), 35_672);
  assert.equal(quarterTrips({}), 0);
  for (const f of ["lib/landscape.ts", "components/sections/Operations.tsx", "components/sections/KeyStats.tsx"]) {
    const src = readFileSync(f, "utf8");
    assert.ok(src.includes("quarterTrips(") && src.includes("trips_total"), `${f} reads the filed count`);
    assert.ok(!/rides_per_week \?\? 0\) \* 13/.test(src), `${f} still rebuilds trips from the weekly rate`);
  }
});

test("6d. a quarter where passengers per trip moved by a fifth or more is named, with no reason invented", () => {
  // The real filings: Waymo, 1.26 in Q1 2026 and 1.58 in Q2 2026.
  const { quarters } = milesQuarters([WAYMO_Q1, WAYMO_Q2]);
  const steps = passengerSteps(quarters);
  assert.equal(steps.length, 1);
  assert.equal(passengerStepLine(steps[0]), "Passengers per trip rose from 1.26 in Q1 2026 to 1.58 in Q2 2026. That is as filed. The filing does not say why.");
  assert.deepEqual(voiceProblems(passengerStepLine(steps[0]), "line"), []);
  const out = html({ name: "Waymo", quarters, leftOut: [], permit: PAGE_COPY.cpucMiles.waymoPermit });
  assert.ok(visibleText(out).includes("Passengers per trip rose from 1.26 in Q1 2026 to 1.58 in Q2 2026. That is as filed. The filing does not say why."));
  // A fall is said as a fall; a smaller move is not noted; the rule is a fifth of the earlier figure.
  const q = (start: string, end: string, pax: number): MilesRow => ({ ...WAYMO_Q1, period_start: start, period_end: end, passengers_carried: String(pax), trips_total: "1000" });
  const fell = passengerSteps(milesQuarters([q("2026-01-01", "2026-03-31", 1830), q("2026-04-01", "2026-06-30", 1370)]).quarters);
  assert.equal(passengerStepLine(fell[0]), "Passengers per trip fell from 1.83 in Q1 2026 to 1.37 in Q2 2026. That is as filed. The filing does not say why.");
  assert.equal(passengerSteps(milesQuarters([q("2026-01-01", "2026-03-31", 1400), q("2026-04-01", "2026-06-30", 1290)]).quarters).length, 0);
  assert.equal(passengerSteps(milesQuarters([q("2026-01-01", "2026-03-31", 1000), q("2026-04-01", "2026-06-30", 1200)]).quarters).length, 1, "exactly a fifth counts");
  assert.equal(passengerSteps(milesQuarters([q("2026-01-01", "2026-03-31", 1000), q("2026-04-01", "2026-06-30", 1199)]).quarters).length, 0);
  assert.equal(PASSENGER_STEP, 0.2);
  // Only neighbouring quarters are compared: with a quarter missing between them there is no step.
  assert.equal(passengerSteps(milesQuarters([q("2025-10-01", "2025-12-31", 1000), q("2026-04-01", "2026-06-30", 1600)]).quarters).length, 0);
  // Across a year end is still next door. A quarter with no passenger count is not compared.
  assert.equal(passengerSteps(milesQuarters([q("2025-10-01", "2025-12-31", 1000), q("2026-01-01", "2026-03-31", 1600)]).quarters).length, 1);
  assert.equal(passengerSteps(milesQuarters([q("2026-01-01", "2026-03-31", 1000), { ...q("2026-04-01", "2026-06-30", 0), passengers_carried: null }]).quarters).length, 0);
  assert.deepEqual(passengerSteps([]), []);
  // With no step the section carries no such line.
  assert.ok(!visibleText(html({ name: "Zoox", quarters: milesQuarters([ZOOX_Q2]).quarters, leftOut: [], permit: PAGE_COPY.cpucMiles.zooxPermit })).includes("The filing does not say why"));
});

test("7. with no quarter to show, the section says so and draws no table; a missing passenger count says not filed", () => {
  const empty = html({ name: "Zoox", quarters: [], leftOut: [], permit: PAGE_COPY.cpucMiles.zooxPermit });
  assert.ok(visibleText(empty).includes("No California filing on file here splits Zoox's miles") && !empty.includes("<table") && !empty.includes("Not shown"));
  const noPax = html({ name: "Zoox", quarters: milesQuarters([{ ...ZOOX_Q2, passengers_carried: null }]).quarters, leftOut: [], permit: PAGE_COPY.cpucMiles.zooxPermit });
  assert.ok(noPax.includes(">not filed</td>"));
});

test("8. derived figures are kept apart from the record, on both pages, and written down", () => {
  for (const f of ["lib/scoreboard.ts", "lib/scoreboard-data.ts", "lib/data-export.ts", "lib/data-export-data.ts", "lib/changelog.ts", "lib/fleet-page.ts", "lib/city-pages.ts", "lib/operators.ts", "lib/takeaways.ts", "lib/home-latest.ts", "lib/landscape.ts"]) {
    assert.ok(existsSync(f), f);
    assert.ok(!readFileSync(f, "utf8").includes("cpuc-miles"), `${f} reads the derived figures`);
  }
  const waymo = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  assert.ok(waymo.includes("getWaymoCpucMiles()") && waymo.includes('<MilesSplit name="Waymo"') && waymo.includes('href="#miles-split"'));
  const zoox = readFileSync("app/(public)/zoox/page.tsx", "utf8");
  assert.ok(zoox.includes('getPilotCpucMiles("zoox")') && zoox.includes('<MilesSplit name="Zoox"'));
  const read = readFileSync("lib/cpuc-miles-data.ts", "utf8");
  // Waymo's deployment series only, and a pilot program's own rows only.
  assert.ok(read.includes('.is("city_id", null).is("program_id", null)') && read.includes('.eq("program_id", program.data.id).eq("tier", "pilot")'));
  assert.ok(!/\.catch\(/.test(read) && (read.match(/throw new Error\(/g) ?? []).length === 4, "a failed read throws; it is not swallowed");
  // The rule is in the methodology and its version log.
  // Re-pointed by lane 56, which added 1.4: the entry is found by number.
  assert.ok(METHODOLOGY_VERSIONS.some((v) => v.version === "1.3"));
  assert.ok(Number(currentMethodologyVersion().version) >= 1.3);
  assert.ok(METHODOLOGY_VERSIONS.find((v) => v.version === "1.3")!.changes[0].includes("derived"));
  assert.ok(COPY_DRAFTS.methodology_body.includes("marked derived") && COPY_DRAFTS.methodology_body.includes("with a passenger on board"));
});

if (failures > 0) {
  console.error(`\n${failures} cpuc miles test(s) failed`);
  process.exit(1);
}
console.log("\nall cpuc miles tests passed");
