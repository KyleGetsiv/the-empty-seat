// The map on a deep dive: which cities it plots, where, and what it says.
// No database.
// Run: npx tsx scripts/test-deep-dive-map.ts
// Plan: plans/lane-43-maps-and-financials.md (43c).

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { MARKER } from "@/lib/marker-spread";
import { programColor } from "@/lib/operator-colors";
import { HUMAN_DRIVER_INK, cityPoint, deepDiveInk, deepDiveMapCities, deepDiveMapLine, mapCityLabel, type MapSourceCity } from "@/lib/deep-dive-map";
import { computeStateTiers, supervisionCountsAsDriverless, type StatesFeatureCollection } from "@/lib/state-tiers";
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

const city = (over: Partial<MapSourceCity> = {}): MapSourceCity => ({
  name: "Austin", country: "US", status: "public", launch_date: "2025-06-22", human_driver: false,
  status_as_of: "2026-09-04", status_source_tier: "press_reported", status_source_url: "https://example.com/a",
  latitude: 30.2672, longitude: -97.7431, ...over,
});

test("1. a sourced city is plotted at its own point, with its status, date and evidence", () => {
  const { plotted, unplaced } = deepDiveMapCities([city()]);
  assert.deepEqual(plotted, [{ name: "Austin", status: "public", latitude: 30.2672, longitude: -97.7431, humanDriver: false, asOf: "2026-09-04", evidence: "press" }]);
  assert.deepEqual(unplaced, []);
  assert.equal(deepDiveMapCities([city({ status_source_tier: "company_disclosed" })]).plotted[0].evidence, "company");
  assert.equal(deepDiveMapCities([city({ status_source_tier: "regulatory" })]).plotted[0].evidence, "regulator");
  // Numbers that arrive as text from the database are read as numbers.
  assert.equal(deepDiveMapCities([city({ latitude: "30.2672", longitude: "-97.7431" })]).plotted[0].latitude, 30.2672);
});

test("2. a city record without a source, a date or a tier is not drawn, the rule the page's sentences follow", () => {
  for (const missing of [{ status_source_url: null }, { status_as_of: null }, { status_source_tier: null }, { status_source_url: "http://not-https.example" }]) {
    const out = deepDiveMapCities([city(missing)]);
    assert.deepEqual([out.plotted.length, out.unplaced.length], [0, 0], JSON.stringify(missing));
  }
  const page = readFileSync("components/deepdive/OperatorDeepDive.tsx", "utf8");
  assert.ok(page.includes("const mapData = deepDiveMapCities(profile.cities);"));
  assert.ok(readFileSync("lib/deep-dive-map.ts", "utf8").includes("if (!hasStatusSource(c)) continue;"));
});

test("3. a row with no point of its own is placed at its city's centre, and an unknown city is named, not dropped", () => {
  // San Antonio and Fort Worth were created by the status route with no coordinates.
  const out = deepDiveMapCities([city({ name: "San Antonio", latitude: null, longitude: null }), city({ name: "Fort Worth", latitude: null, longitude: null }), city({ name: "Atlantis", latitude: null, longitude: null })]);
  assert.deepEqual(out.plotted.map((c) => [c.name, c.latitude, c.longitude]), [["Fort Worth", 32.7555, -97.3308], ["San Antonio", 29.4241, -98.4936]]);
  assert.deepEqual(out.unplaced, ["Atlantis"]);
  // (0, 0) on file is a missing value: the city's centre is used.
  assert.equal(deepDiveMapCities([city({ latitude: 0, longitude: 0 })]).plotted[0].latitude, 30.2672);
  // A row's own point wins over the table.
  assert.equal(deepDiveMapCities([city({ latitude: 30.5, longitude: -97.9 })]).plotted[0].latitude, 30.5);
  assert.equal(cityPoint(" san francisco bay area ", "us")?.[0], 37.7749);
  assert.equal(cityPoint("Austin", "GB"), null, "the country is part of the key");
  // Every point in the table is in the United States' lower 48.
  const src = readFileSync("lib/deep-dive-map.ts", "utf8");
  const points = [...src.matchAll(/"[a-z ]+\|US": \[(-?[\d.]+), (-?[\d.]+)\]/g)];
  assert.ok(points.length >= 20);
  for (const m of points) assert.ok(Number(m[1]) > 24 && Number(m[1]) < 50 && Number(m[2]) > -125 && Number(m[2]) < -66, m[0]);
});

// Two squares standing in for two states.
const STATES: StatesFeatureCollection = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { st: "TX" }, geometry: { type: "Polygon", coordinates: [[[-107, 25], [-93, 25], [-93, 37], [-107, 37], [-107, 25]]] } },
    { type: "Feature", properties: { st: "CA" }, geometry: { type: "Polygon", coordinates: [[[-125, 32], [-114, 32], [-114, 42], [-125, 42], [-125, 32]]] } },
  ],
} as unknown as StatesFeatureCollection;

test("4. a city where a human drives is gray and does not shade its state", () => {
  const { plotted } = deepDiveMapCities([city(), city({ name: "San Francisco Bay Area", human_driver: true, latitude: 37.7749, longitude: -122.4194 })]);
  const bay = plotted.find((c) => c.name === "San Francisco Bay Area")!;
  assert.equal(bay.humanDriver, true);
  // What the map component passes to the shading: driverless only where the
  // operator runs without a human and this city is not a human-driver city.
  const shading = (driverless: boolean) => computeStateTiers(plotted.map((c) => ({ status: c.status, latitude: c.latitude, longitude: c.longitude, driverless: driverless && !c.humanDriver })), STATES);
  assert.deepEqual(shading(supervisionCountsAsDriverless("mixed")), { TX: 3 }, "Texas is shaded; California, where a human drives, is not");
  assert.deepEqual(shading(supervisionCountsAsDriverless("safety_operator")), {}, "an operator with a safety operator everywhere shades nothing");
  const map = readFileSync("components/deepdive/DeepDiveMap.tsx", "utf8");
  assert.ok(map.includes("driverless: driverless && !c.humanDriver"));
  assert.ok(map.includes("color: c.humanDriver ? HUMAN_DRIVER_INK : ink"));
  assert.equal(HUMAN_DRIVER_INK, "#6B6B6B");
});

test("5. the sentence above the map counts only what is plotted, and passes the voice rules", () => {
  const nine = deepDiveMapCities([
    ...["Austin", "Dallas", "Houston", "Miami", "Orlando", "Tampa", "San Antonio", "Fort Worth"].map((name) => city({ name, latitude: null, longitude: null })),
    city({ name: "San Francisco Bay Area", human_driver: true, latitude: null, longitude: null }),
  ]);
  assert.equal(deepDiveMapLine("Tesla Robotaxi", nine), "Tesla Robotaxi is on this map in nine cities, from the city records on this page. Eight are open to the public with no human driver. A gray marker is a city where a human drives every car; it does not shade its state. Service areas are not drawn: none is on file with a source.");
  const one = deepDiveMapCities([city({ name: "Las Vegas", latitude: null, longitude: null, status_source_tier: "company_disclosed" })]);
  assert.equal(deepDiveMapLine("Zoox", one), "Zoox is on this map in one city, from the city records on this page. It is open to the public there with no human driver. Service areas are not drawn: none is on file with a source.");
  const mixed = deepDiveMapCities([city({ name: "Las Vegas", latitude: null, longitude: null }), city({ name: "Austin", status: "employee" }), city({ name: "Atlantis", latitude: null, longitude: null })]);
  assert.equal(deepDiveMapLine("Zoox", mixed), "Zoox is on this map in two cities, from the city records on this page. One is open to the public with no human driver. Service areas are not drawn: none is on file with a source. Not placed on the map: Atlantis.");
  assert.ok(deepDiveMapLine("Zoox", deepDiveMapCities([city({ status: "employee" })])).includes("None is open to the public with no human driver."));
  assert.equal(deepDiveMapLine("Zoox", { plotted: [], unplaced: [] }), "");
  for (const line of [deepDiveMapLine("Tesla Robotaxi", nine), deepDiveMapLine("Zoox", one), deepDiveMapLine("Zoox", mixed)]) assert.deepEqual(voiceProblems(line, "long"), [], line);
});

test("6. each plotted city is in the text list under the map, with what the marker shows", () => {
  const [open, human, limited] = deepDiveMapCities([city(), city({ name: "Bay Area", human_driver: true }), city({ name: "Houston", status: "employee", status_source_tier: "company_disclosed" })]).plotted;
  assert.equal(mapCityLabel(open), "open to the public, press");
  assert.equal(mapCityLabel(human), "open to the public, a human drives, press");
  assert.equal(mapCityLabel(limited), "employees only");
  const page = readFileSync("components/deepdive/OperatorDeepDive.tsx", "utf8");
  assert.ok(page.includes("<MapCityList cities={mapData.plotted.map((c) => ({ name: c.name, status: mapCityLabel(c) }))} />"));
  // The section is left out when nothing can be plotted.
  assert.ok(page.includes("{mapData.plotted.length > 0 && ("));
});

test("7. the map is built from markers only, and the profile read asks for the points", () => {
  const map = readFileSync("components/deepdive/DeepDiveMap.tsx", "utf8");
  assert.ok(!/type: "fill"|circlePolygon|service_area/.test(map), "no service area is drawn");
  assert.ok(map.includes("startMap(") && map.includes("addStateFill("));
  // Names from the database go into the popup escaped.
  // The popup is written by the one function that escapes everything it is given (scripts/test-map-popup.ts).
  assert.ok(map.includes("popupHtml(name, p.name, [") && !/setHTML\(\s*`/.test(map), "no hand-written popup markup");
  const client = readFileSync("components/deepdive/DeepDiveMapClient.tsx", "utf8");
  assert.ok(client.includes("ssr: false"));
  // The markers match the legend: only a public city is filled; a waitlist
  // or employee city is a thick ring and an announced one a thin ring.
  assert.ok(map.includes('"circle-color": ["case", ["==", ["get", "isPublic"], 1], ["get", "color"], "#FAFAF7"]'));
  assert.ok(map.includes('"circle-stroke-width": ["case", ["==", ["get", "isPublic"], 1], 0, ["==", ["get", "isAnnounced"], 1], MARKER.thinStroke, MARKER.ringStroke]'));
  assert.ok(MARKER.ringStroke > MARKER.thinStroke, "the limited ring is the thicker of the two");
  assert.ok(client.includes("border: `2px solid ${ink}`") && client.includes("border: `1px solid ${ink}`"));
  assert.ok(readFileSync("lib/operators.ts", "utf8").includes("status_as_of, status_source_tier, latitude, longitude, status_source:sources(url)"));
  // The same ink the landscape map gives each operator.
  for (const slug of ["tesla-robotaxi", "zoox"]) assert.equal(deepDiveInk(slug), programColor(slug), slug);
  assert.ok(readFileSync("components/landscape/OperatorMap.tsx", "utf8").includes('import { programColor } from "@/lib/operator-colors"'));
  // Both deep dives render through the one component that holds the map.
  for (const page of ["app/(public)/tesla/page.tsx", "app/(public)/zoox/page.tsx"]) assert.ok(readFileSync(page, "utf8").includes("<OperatorDeepDive"), page);
});

test("8. every deep dive map is drawn flat, like the landscape map", () => {
  // The owner, 2026-12-30: the flat landscape map reads better, so the deep
  // dive maps use the same projection. A map that names none is drawn on a
  // globe by this version of the library.
  for (const file of ["components/deepdive/DeepDiveMap.tsx", "components/operations/CoverageMap.tsx"]) {
    const src = readFileSync(file, "utf8");
    assert.equal(src.split("new mapboxgl.Map(").length - 1, 1, file);
    assert.ok(src.includes('projection: "mercator"'), file);
  }
  assert.ok(readFileSync("components/landscape/OperatorMap.tsx", "utf8").includes('projection: region === "us" ? "mercator" : "naturalEarth"'));
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall deep dive map tests passed");
