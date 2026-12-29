// Which Waymo cities the operations map plots, and how an announced one is
// kept apart from a city live. No database.
// Run: npx tsx scripts/test-waymo-map.ts
// Plan: plans/lane-43-maps-and-financials.md (43b).

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { voiceProblems } from "@/lib/voice";
import { restLabel } from "@/lib/city-pages";
import { tierForStatus } from "@/lib/state-tiers";
import { ANNOUNCED_NOTE, announcedSentence, announcementConfirmed, isAnnounced, outsideOpeningView, uniqueById, waymoMapCities, type WaymoCityRow } from "@/lib/waymo-map";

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

const EVIDENCE = { status_source_id: "s1", status_as_of: "2026-12-28", status_source_tier: "company_disclosed" };
const row = (over: Partial<WaymoCityRow> = {}): WaymoCityRow => ({ id: "c1", name: "Phoenix", launch_date: "2020-10-08", service_area_sq_mi: "315", status: "public", latitude: "33.4484", longitude: "-112.0740", ...over });

test("1. a launched city and an announced city are both plotted; a row with no point or no date is not", () => {
  const out = waymoMapCities([
    row(),
    row({ id: "c2", name: "Chicago", launch_date: null, service_area_sq_mi: null, status: "announced", latitude: 41.8781, longitude: -87.6298, ...EVIDENCE }),
    row({ id: "c3", name: "No point", latitude: null }),
    row({ id: "c4", name: "No longitude", longitude: "" }),
    // Running, with no launch date on file: a gap in the record, left off as before.
    row({ id: "c5", name: "Undated", launch_date: null, status: "public" }),
    row({ id: "c6", name: "Undated waitlist", launch_date: null, status: "waitlist" }),
  ]);
  assert.deepEqual(out.map((c) => c.name), ["Phoenix", "Chicago"]);
  assert.deepEqual(out[0], { id: "c1", name: "Phoenix", launch_date: "2020-10-08", service_area_sq_mi: 315, status: "public", latitude: 33.4484, longitude: -112.074 });
  assert.deepEqual(out[1], { id: "c2", name: "Chicago", launch_date: null, service_area_sq_mi: null, status: "announced", latitude: 41.8781, longitude: -87.6298 });
});

test("2. an announced city carries no launch date and no service area, whatever the row holds", () => {
  const [c] = waymoMapCities([row({ name: "Boston", status: "announced", launch_date: "2027-06-01", service_area_sq_mi: 40, latitude: 42.36, longitude: -71.06, ...EVIDENCE })]);
  assert.equal(c.launch_date, null, "a planned date is not a launch");
  assert.equal(c.service_area_sq_mi, null);
  assert.equal(isAnnounced(c), true);
  assert.equal(isAnnounced(row()), false);
});

test("2b. an announced city is drawn only when the company or a regulator stands behind the announcement", () => {
  const announced = (over: Partial<WaymoCityRow>) => row({ name: "Boston", status: "announced", launch_date: null, service_area_sq_mi: null, latitude: 42.36, longitude: -71.06, ...over });
  assert.equal(waymoMapCities([announced(EVIDENCE)]).length, 1);
  assert.equal(waymoMapCities([announced({ ...EVIDENCE, status_source_tier: "regulatory" })]).length, 1);
  // Typed into the admin with nothing behind it: not drawn, so not counted
  // in the sentence above the map and not in the list under it.
  assert.equal(waymoMapCities([announced({})]).length, 0);
  assert.equal(waymoMapCities([announced({ ...EVIDENCE, status_source_id: null })]).length, 0, "no source");
  assert.equal(waymoMapCities([announced({ ...EVIDENCE, status_as_of: null })]).length, 0, "no date");
  assert.equal(waymoMapCities([announced({ ...EVIDENCE, status_source_tier: null })]).length, 0, "no tier");
  // Known only from the press or a tracker: Waymo has not announced it.
  assert.equal(waymoMapCities([announced({ ...EVIDENCE, status_source_tier: "press_reported" })]).length, 0);
  assert.equal(waymoMapCities([announced({ ...EVIDENCE, status_source_tier: "community_tracked" })]).length, 0);
  assert.equal(announcementConfirmed(EVIDENCE), true);
  assert.equal(announcementConfirmed({}), false);
  // A launched city is plotted as it always was, evidence or not.
  assert.equal(waymoMapCities([row({})]).length, 1);
  // The page asks the database for the three evidence fields.
  assert.ok(readFileSync("components/sections/Operations.tsx", "utf8").includes("latitude, longitude, status_source_id, status_as_of, status_source_tier"));
});

test("3. an announced city gives its state the lightest shade and never a live one", () => {
  assert.equal(tierForStatus("announced"), 1);
  assert.ok(tierForStatus("announced")! < tierForStatus("waitlist")! && tierForStatus("waitlist")! < tierForStatus("public")!);
});

test("4. cities outside the opening view are named in words", () => {
  assert.equal(outsideOpeningView({ latitude: 51.5074, longitude: -0.1278 }), true, "London");
  assert.equal(outsideOpeningView({ latitude: 35.6762, longitude: 139.6503 }), true, "Tokyo");
  for (const [name, latitude, longitude] of [["Seattle", 47.6062, -122.3321], ["Boston", 42.3601, -71.0589], ["Miami", 25.7617, -80.1918], ["San Diego", 32.7157, -117.1611], ["Minneapolis", 44.9778, -93.265]] as const) {
    assert.equal(outsideOpeningView({ latitude, longitude }), false, name);
  }
  assert.equal(announcedSentence(0, []), "");
  assert.equal(announcedSentence(17, ["London", "Tokyo"]), " Hollow markers are the 17 cities Waymo has announced and not opened. None is open to riders, and none counts as a city live. London and Tokyo are outside the opening view.");
  assert.equal(announcedSentence(1, []), " A hollow marker is the one city Waymo has announced and not opened. It is not open to riders and does not count as a city live.");
  assert.equal(announcedSentence(3, ["London"]), " Hollow markers are the 3 cities Waymo has announced and not opened. None is open to riders, and none counts as a city live. London is outside the opening view.");
  assert.ok(announcedSentence(4, ["London", "Tokyo", "Paris"]).endsWith("London, Tokyo and Paris are outside the opening view."));
  for (const s of [announcedSentence(17, ["London", "Tokyo"]), announcedSentence(1, []), ANNOUNCED_NOTE]) assert.deepEqual(voiceProblems(s, "long"), [], s);
});

test("5. the page and the map use the split, and the map draws an announced city hollow with its own note", () => {
  const section = readFileSync("components/sections/Operations.tsx", "utf8");
  assert.ok(section.includes("const mapCities: MapCity[] = waymoMapCities(cities);"));
  assert.ok(section.includes("{announcedSentence(announced.length, outOfView)}"));
  // The query no longer drops rows with no launch date; the timeline still does.
  assert.ok(!section.includes('.not("launch_date", "is", null)'));
  assert.ok(section.includes(".filter((c) => c.launch_date !== null)"), "the launch timeline takes launched cities only");
  // Every plotted city is in the text list under the map, announced ones included.
  assert.ok(section.includes("<MapCityList cities={mapCities.map((c) => ({ name: c.name, status: c.status }))} />"));
  const map = readFileSync("components/operations/CoverageMap.tsx", "utf8");
  assert.ok(map.includes('id: "announced-dot"') && map.includes('"circle-color": "#FFFFFF"'));
  // An announced city returns before any cohort colour is worked out, and so gets no service area either.
  assert.ok(map.includes("if (isAnnounced(city) || city.launch_date === null) return null;"));
  assert.ok(map.indexOf("city.launch_date === null) return null;") < map.indexOf("cohortColor: getCohortBucket(city.launch_date).color"), "no cohort colour is worked out for an announced city");
  assert.ok(map.includes("if (!props || city.service_area_sq_mi === null) continue;"));
  assert.ok(map.includes("else announced.push({ type: \"Feature\", geometry, properties: { name: city.name, launch_date: null, service_area_sq_mi: null, status: city.status } });"));
  assert.ok(map.includes(": [ANNOUNCED_NOTE]))") && map.includes('"announced-dot",\n      ];'));
  const legend = readFileSync("components/operations/CoverageMapClient.tsx", "utf8");
  assert.ok(legend.includes("announced, not open") && legend.includes("cities.flatMap((c) => (c.launch_date ? [c.launch_date] : []))"));
});

test("6. nothing that counts cities live reads the announced status as live", () => {
  const pages = readFileSync("lib/city-pages.ts", "utf8");
  assert.ok(pages.includes('const CARRYING = new Set(["public", "waitlist"]);'), "the city ranking counts public and waitlist only");
  // The Waymo page's own count of cities served.
  assert.ok(readFileSync("components/sections/KeyStats.tsx", "utf8").includes('.in("status", ["public", "waitlist"])'));
});

test("7. a Waymo row that both readers return is on the landscape map once", () => {
  const waymo = [{ id: "a", program_slug: "waymo-one", name: "Chicago" }, { id: "b", program_slug: "waymo-one", name: "Phoenix" }];
  const byProgram = [{ id: "a", program_slug: "waymo-one", name: "Chicago" }, { id: "c", program_slug: "zoox", name: "Las Vegas" }];
  assert.deepEqual(uniqueById(waymo, byProgram).map((c) => c.id), ["a", "b", "c"]);
  assert.equal(uniqueById(waymo, byProgram)[0], waymo[0], "the first reading is the one kept");
  assert.deepEqual(uniqueById([], []), []);
  // Two different rows in one city are both kept: they are two operators.
  assert.equal(uniqueById([{ id: "x" }], [{ id: "y" }]).length, 2);
  assert.ok(readFileSync("app/(public)/landscape/page.tsx", "utf8").includes("const allCities = uniqueById(waymoCities, competitorCities);"));
  // The route gives a new row the program its company leads, which is why this is needed.
  assert.ok(readFileSync("scripts/update-city-status-sources.ts", "utf8").includes("program_id: led.data.length === 1 ? led.data[0].id : null"));
});

test("8. on the cities index, a city that is only announced does not read as a city in service", () => {
  const page = (operators: number, unsourced: number, reported: number, carrying: number, humanDriven = 0) => ({ operators: Array(operators).fill({}) as never, unsourced, reported, carrying, humanDriven });
  // Waymo announced, nobody carrying: confirmed, and it says nobody rides yet.
  assert.equal(restLabel(page(1, 0, 0, 0)), "1 on record, 1 confirmed, none carrying riders yet");
  // A city with a confirmed operator carrying riders reads as before.
  assert.equal(restLabel(page(3, 0, 2, 1)), "3 on record, 1 confirmed");
  assert.equal(restLabel(page(1, 0, 0, 0, 1)), "1 on record, 1 confirmed");
  // Known only from the press: nothing is confirmed, so nothing is added.
  assert.equal(restLabel(page(1, 0, 1, 0)), "1 on record, 0 confirmed");
  assert.equal(restLabel(page(2, 1, 1, 0)), "2 on record, 0 confirmed");
  assert.ok(readFileSync("components/cities/CityViews.tsx", "utf8").includes("{restLabel(c)}"));
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall waymo map tests passed");
