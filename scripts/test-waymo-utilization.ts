// Waymo's paid rides per vehicle per day: what it stands on, its arithmetic,
// how it is marked, and that it stays out of the record. No database.
// Run: npx tsx scripts/test-waymo-utilization.ts
// Plan: plans/lane-50-utilization.md (50b).

import { strict as assert } from "assert";
import { existsSync, readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Utilization } from "@/components/waymo/Utilization";
import { visibleText } from "@/lib/checks/live-site";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { METHODOLOGY_VERSIONS, currentMethodologyVersion } from "@/lib/methodology-versions";
import { PAGE_COPY } from "@/lib/page-copy";
import { STATIC_ROUTES } from "@/lib/site-map";
import { voiceProblems } from "@/lib/voice";
import { dayNumber, notUsedLine, paceOn, usableDisclosures, type RideDisclosure, type RideRow } from "@/lib/waymo-revenue";
import { basisNote, showPace, showRidesPerVehicle, usableFleet, utilization, utilizationTakeaway, type FleetDisclosure } from "@/lib/waymo-utilization";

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

const FLOOR = 'A floor: the source says "more than" or similar, so the true figure is higher.';
const row = (as_of: string, value: number, over: Partial<RideRow> = {}): RideRow => ({
  value, as_of, attribution: "company", source_tier: "company_disclosed", stated_by: "Waymo blog", notes: null, source: { url: `https://waymo.com/blog/${as_of}`, publisher: "Waymo" }, ...over,
});
const rides = (asOf: string, weeklyRides: number, floor = false): RideDisclosure => ({ asOf, weeklyRides, ...(floor ? { floor: true } : {}), statedBy: "Waymo blog", sourceUrl: `https://waymo.com/rides/${asOf}`, publisher: "Waymo" });
const fleet = (asOf: string, vehicles: number, floor = false): FleetDisclosure => ({ asOf, vehicles, floor, statedBy: "Waymo blog", sourceUrl: `https://waymo.com/fleet/${asOf}`, publisher: "Waymo" });
const close = (a: number, b: number, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} is not ${b}`);

// The ride counts as the revenue build holds them, and the fleet sizes on file.
const RIDES = [rides("2024-06-25", 50_000), rides("2024-08-20", 100_000), rides("2024-10-29", 150_000), rides("2025-02-26", 200_000), rides("2025-04-24", 250_000), rides("2026-02-02", 400_000), rides("2026-03-26", 500_000), rides("2026-12-22", 925_000, true)];
const FLEET = [fleet("2025-05-05", 1_500, true), fleet("2026-12-22", 7_000, true)];

test("1. the figure stands only on fleet sizes the company stated, each with its own page on file", () => {
  const { used, excluded } = usableFleet([
    row("2026-12-22", 7_000, { notes: `${FLOOR} From the year in review.` }),
    row("2025-05-05", 1_500),
    // Waymo's figure, reported by the press: listed, not used.
    row("2024-08-20", 700, { source_tier: "press_reported", stated_by: "Waymo-provided figure reported by NBC News", source: { url: "https://www.nbcnews.com/x", publisher: "NBC News" } }),
    // A regulator counts something else.
    row("2026-05-06", 3_791, { source_tier: "regulatory", stated_by: "NHTSA filing" }),
    row("2026-01-10", 2_500, { attribution: "media", source_tier: "press_reported" }),
    row("2026-02-02", 2_800, { source: null }),
    row("2026-02-03", 2_800, { source: { url: "http://waymo.com/not-https", publisher: "Waymo" } }),
    row("2026-03-01", 0),
    row("soon", 3_000),
  ]);
  assert.deepEqual(used.map((f) => [f.asOf, f.vehicles, f.floor]), [["2025-05-05", 1_500, false], ["2026-12-22", 7_000, true]], "oldest first, the floor read from the reviewed note");
  assert.deepEqual(used[0], { asOf: "2025-05-05", vehicles: 1_500, floor: false, statedBy: "Waymo blog", sourceUrl: "https://waymo.com/blog/2025-05-05", publisher: "Waymo" });
  const why = Object.fromEntries(excluded.map((e) => [e.asOf, e.why]));
  assert.equal(why["2024-08-20"], "the source on file is a press report, not the company's own statement");
  assert.equal(why["2026-05-06"], "a regulator's count, not Waymo's own statement of its fleet");
  assert.equal(why["2026-01-10"], "not stated by Waymo or Alphabet");
  assert.equal(why["2026-02-02"], "no source is on file for it");
  assert.equal(why["2026-02-03"], "no source is on file for it");
  assert.equal(why["2026-03-01"], "the date or the count on file cannot be read");
  assert.equal(why["soon"], "the date or the count on file cannot be read");
  assert.equal(used.length + excluded.length, 9, "every row is either used or listed with a reason");
  assert.deepEqual(usableFleet([]), { used: [], excluded: [] });
});

test("2. a ride count carries its floor from the reviewed note, and only then", () => {
  const { used } = usableDisclosures([row("2026-12-22", 925_000, { notes: `${FLOOR} Waymo's year in review.` }), row("2026-03-26", 500_000, { notes: "Stated as paid rides." }), row("2026-02-02", 400_000)]);
  assert.deepEqual(used.map((d) => d.floor ?? false), [false, false, true]);
  assert.ok(!("floor" in used[0]), "a count that is not a floor is the same object it was before this field existed");
});

test("3. a fleet size and a ride count stated the same day: rides a week, over seven, over vehicles", () => {
  const { points, unpaired } = utilization(FLEET, RIDES);
  assert.equal(unpaired.length, 0);
  const latest = points[points.length - 1];
  assert.equal(latest.basis.kind, "stated");
  assert.equal(latest.weeklyRides, 925_000);
  close(latest.ridesPerVehiclePerDay, 925_000 / 7 / 7_000);
  assert.equal(showRidesPerVehicle(latest.ridesPerVehiclePerDay), "19");
  assert.equal(basisNote(latest.basis), "stated the same day");
});

test("4. no count that day: the pace on the revenue build's own line, marked as a model", () => {
  const { points } = utilization(FLEET, RIDES);
  const p = points[0];
  assert.equal(p.fleet.asOf, "2025-05-05");
  assert.equal(p.basis.kind, "line");
  // 11 days into the 284 between Apr 24, 2025 (250,000) and Feb 2, 2026 (400,000).
  close(p.weeklyRides, 250_000 + (150_000 * 11) / 284);
  close(p.weeklyRides, paceOn(dayNumber("2025-05-05"), RIDES) as number);
  close(p.ridesPerVehiclePerDay, (250_000 + (150_000 * 11) / 284) / 7 / 1_500);
  assert.equal(showRidesPerVehicle(p.ridesPerVehiclePerDay), "24");
  assert.equal(showPace(p.weeklyRides), "256,000");
  assert.equal(showPace(925_499), "925,000");
  assert.equal(basisNote(p.basis), "model: on the line from Apr 24, 2025 to Feb 2, 2026");
  if (p.basis.kind === "line") assert.deepEqual([p.basis.before.asOf, p.basis.after.asOf], ["2025-04-24", "2026-02-02"]);
});

test("5. a fleet size outside the ride counts gets no figure: nothing is carried forward or back", () => {
  const got = utilization([fleet("2024-01-01", 300), fleet("2025-05-05", 1_500), fleet("2027-01-15", 8_000)], RIDES);
  assert.deepEqual(got.points.map((p) => p.fleet.asOf), ["2025-05-05"]);
  assert.deepEqual(got.unpaired.map((u) => [u.fleet.asOf, u.why]), [
    ["2024-01-01", "it is dated before the first paid ride count on file"],
    ["2027-01-15", "it is dated after the latest paid ride count on file"],
  ]);
  assert.deepEqual(utilization(FLEET, []).unpaired.map((u) => u.why), ["no paid ride count is on file", "no paid ride count is on file"]);
  assert.deepEqual(utilization([], RIDES), { points: [], unpaired: [] });
  // The day of the first count and the day of the last are both inside.
  assert.equal(utilization([fleet("2024-06-25", 600), fleet("2026-12-22", 7_000)], RIDES).points.length, 2);
});

test("6. two ride counts on one day: the higher is set against the fleet; order of input does not matter", () => {
  const twice = [rides("2026-03-26", 500_000), rides("2026-12-22", 900_000), rides("2026-12-22", 925_000)];
  assert.equal(utilization([fleet("2026-12-22", 7_000)], twice).points[0].weeklyRides, 925_000);
  assert.equal(utilization([fleet("2026-12-22", 7_000)], [...twice].reverse()).points[0].weeklyRides, 925_000);
});

test("7. the first sentences name the model, the day and both inputs, floors as floors", () => {
  const { points } = utilization(FLEET, RIDES);
  assert.equal(utilizationTakeaway(points), "Model: about 19 paid rides per vehicle per day on Dec 22, 2026, counting every vehicle in the fleet, in service or not. That is more than 925,000 paid rides a week over more than 7,000 vehicles.");
  assert.equal(utilizationTakeaway(points.slice(0, 1)), "Model: about 24 paid rides per vehicle per day on May 5, 2025, counting every vehicle in the fleet, in service or not. That is a pace of 256,000 paid rides a week over more than 1,500 vehicles.");
  assert.equal(utilizationTakeaway(utilization([fleet("2026-12-22", 7_000)], [rides("2026-12-22", 925_000)]).points), "Model: about 19 paid rides per vehicle per day on Dec 22, 2026, counting every vehicle in the fleet, in service or not. That is 925,000 paid rides a week over 7,000 vehicles.");
  assert.equal(utilizationTakeaway([]), "Waymo has stated no fleet size and paid ride count that can be set against each other here. Rides per vehicle is not shown.");
  for (const pts of [points, points.slice(0, 1), []]) assert.deepEqual(voiceProblems(utilizationTakeaway(pts), "takeaway"), []);
  for (const [key, text] of Object.entries(PAGE_COPY.waymoUtilization)) assert.deepEqual(voiceProblems(text, key === "heading" ? "heading" : "line"), [], key);
});

const html = (props: Parameters<typeof Utilization>[0]) => renderToStaticMarkup(createElement(Utilization, props));

test("8. the section: disclosed figures link to their sources, the model value is marked and never bold", () => {
  const { points, unpaired } = utilization([...FLEET, fleet("2027-01-15", 8_000, true)], RIDES);
  const { excluded } = usableFleet([row("2024-08-20", 700, { source_tier: "press_reported", stated_by: "Waymo figure, reported by NBC News", source: { url: "https://www.nbcnews.com/x", publisher: "NBC News" } })]);
  const out = html({ points, unpaired, excluded });
  const text = visibleText(out);
  assert.ok(text.includes("Model: about 19 paid rides per vehicle per day on Dec 22, 2026, counting every vehicle in the fleet, in service or not."));
  // The fleet and the stated count are links to where they were stated, opened in a new tab.
  assert.ok(out.includes('<a href="https://waymo.com/fleet/2026-12-22" target="_blank" rel="noopener noreferrer"'));
  assert.ok(out.includes(">7,000+</a>") && out.includes(">1,500+</a>") && out.includes(">925,000+</a>"));
  assert.ok(out.includes('<a href="https://waymo.com/rides/2026-12-22" target="_blank" rel="noopener noreferrer"'));
  // The pace read off the line is not a link and says model; its two ends are linked under the table.
  assert.ok(/256,000<span[^>]*>model<\/span>/.test(out) && !out.includes("255,810"), "a pace off the line is shown to the nearest thousand");
  assert.ok(/May 5, 2025: no ride count was stated that day\. The pace is on the straight line from 250,000 on Apr 24, 2025 to 400,000 on Feb 2, 2026 ?\./.test(text));
  assert.ok(out.includes('href="https://waymo.com/rides/2025-04-24"') && out.includes('href="https://waymo.com/rides/2026-02-02"'));
  // The result line is marked model and holds whole numbers.
  assert.ok(/Rides per vehicle per day <span[^>]*>model<\/span>/.test(out));
  assert.ok(/>24<\/td>/.test(out) && />19<\/td>/.test(out));
  assert.ok(!/\d\.\d+<\/td>/.test(out), "no decimal places on a figure built from round numbers");
  // Oldest on the left.
  assert.ok(out.indexOf("May 5, 2025</th>") < out.indexOf("Dec 22, 2026</th>"));
  // What was not used is listed with its reason and source.
  assert.ok(/700 vehicles, Aug 20, 2024, Waymo figure, reported by NBC News: the source on file is a press report, not the company's own statement \( ?source ?\) ?\./.test(text));
  assert.ok(/8,000\+ vehicles, Jan 15, 2027: it is dated after the latest paid ride count on file \( ?source ?\) ?\./.test(text));
  assert.ok(out.includes('href="https://www.nbcnews.com/x"') && out.includes('href="https://waymo.com/fleet/2027-01-15"'));
  const src = readFileSync("components/waymo/Utilization.tsx", "utf8");
  assert.ok(!/font-bold|font-semibold|font-medium|<strong|<b>/.test(src), "a model value is never bold, and nothing else in the section is either");
});

test("8b. a figure with no source, or one that cannot be read, is never printed in a Not used list", () => {
  // Codex review, pull request 158: leaving a number out of the model does not excuse publishing it unsourced.
  const { excluded } = usableFleet([
    row("2026-02-02", 2_800, { source: null }),
    row("2026-03-01", 0),
    row("soon", 3_333),
    row("2024-08-20", 700, { source_tier: "press_reported", stated_by: "Waymo figure, reported by NBC News", source: { url: "https://www.nbcnews.com/x", publisher: "NBC News" } }),
  ]);
  const out = html({ points: [], unpaired: [], excluded });
  const text = visibleText(out);
  assert.ok(text.includes("A fleet size dated Feb 2, 2026 is on file with no source. It is withheld."));
  assert.ok(!text.includes("2,800") && !text.includes("3,333") && !/\b0 vehicles/.test(text));
  assert.equal((text.match(/A fleet size on file cannot be read \(its date or its count\) and is not used\./g) ?? []).length, 2);
  assert.ok(text.includes("700 vehicles, Aug 20, 2024"), "a sourced figure is still listed with its reason");
  assert.deepEqual(notUsedLine({ asOf: "2026-02-02", value: 400_000, statedBy: null, sourceUrl: null, why: "no source is on file for it" }, "weekly ride count", "a week"), { text: "A weekly ride count dated Feb 2, 2026 is on file with no source. It is withheld", link: false });
  assert.deepEqual(notUsedLine({ asOf: "2025-12-08", value: 450_000, statedBy: "Tiger Global", sourceUrl: "https://x.test/a", why: "not stated by Waymo or Alphabet" }, "weekly ride count", "a week"), { text: "450,000 a week, Dec 8, 2025, Tiger Global: not stated by Waymo or Alphabet", link: true });
  // The revenue build's own list is written by the same function.
  const page = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  assert.ok(page.includes('notUsedLine({ ...d, value: d.weeklyRides }, "weekly ride count", "a week")') && !page.includes('{d.weeklyRides.toLocaleString("en-US")} a week, {shortDay(d.asOf)}'));
});

test("9. with nothing to pair, the section says so and draws no table", () => {
  const out = html({ points: [], unpaired: [], excluded: [] });
  assert.ok(visibleText(out).includes("Rides per vehicle is not shown."));
  assert.ok(!out.includes("<table") && !out.includes("Fleet sizes not used"));
  // The footnotes that remain are still stated (lane 70a kept the method and the fleet caveat as small print, and removed two paragraphs).
  assert.ok(visibleText(out).includes(PAGE_COPY.waymoUtilization.fleet));
});

test("10. the model is kept apart from the record, and written down", () => {
  for (const f of ["lib/scoreboard.ts", "lib/scoreboard-data.ts", "lib/data-export.ts", "lib/data-export-data.ts", "lib/changelog.ts", "lib/fleet-page.ts", "lib/city-pages.ts", "lib/operators.ts", "lib/takeaways.ts", "lib/home-latest.ts", "lib/landscape.ts"]) {
    assert.ok(existsSync(f), f);
    assert.ok(!readFileSync(f, "utf8").includes("waymo-utilization"), `${f} reads the model`);
  }
  // One read of ride counts for both models on the page.
  const page = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  assert.ok(page.includes("getWaymoUtilization(build.used)") && page.includes('href="#rides-per-vehicle"'));
  // The page is "Estimated financials and unit economics" (the owner's name, 2026-12-29); the revenue build is its first section, with its own heading and a link to it.
  assert.equal(PAGE_COPY.waymoFinancials.heading, "Estimated financials and unit economics");
  assert.ok(page.includes('title: "Waymo: estimated financials and unit economics | The Empty Seat"') && page.includes('<h2 id="revenue-build"') && page.includes('href="#revenue-build"'));
  assert.ok(page.indexOf('<h2 id="revenue-build"') < page.indexOf("<RevenueBuild ") && page.indexOf("<RevenueBuild ") < page.indexOf("<Utilization "));
  const read = readFileSync("lib/waymo-utilization-data.ts", "utf8");
  assert.ok(read.includes('.eq("company_id", company.data.id)') && read.includes('.eq("metric", "fleet_size")'), "Waymo's fleet rows only");
  assert.ok(!/\.catch\(/.test(read), "a failed read throws; it is not swallowed");
  // Listed as a model wherever the page is listed.
  const route = STATIC_ROUTES.find((r) => r.path === "/waymo/financials");
  // Three since lane 67b brought unit economics in.
  assert.ok(route && route.about.startsWith("Three models, each marked as one") && route.about.includes("rides per vehicle"));
  // Version 1.2 is the one that brought this model in; test-cpuc-miles holds the current version.
  const v12 = METHODOLOGY_VERSIONS.find((v) => v.version === "1.2");
  assert.ok(v12 && v12.changes[0].includes("rides per vehicle"));
  assert.ok(Number(currentMethodologyVersion().version) >= 1.2);
  assert.ok(COPY_DRAFTS.methodology_body.includes("paid rides per vehicle per day"));
  assert.ok(readFileSync("AGENTS.md", "utf8").includes("**A model is marked as a model.**"));
});

if (failures > 0) {
  console.error(`\n${failures} waymo utilization test(s) failed`);
  process.exit(1);
}
console.log("\nall waymo utilization tests passed");
