// Markers that would overlap on the landscape map are set side by side, and
// the map sits near the top of its page. No browser, no map.
// Run: npx tsx scripts/test-marker-spread.ts
// Plan: plans/lane-45-landscape-map.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { MARKER, spreadOnMap, spreadOverlaps, type ScreenPoint } from "@/lib/marker-spread";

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

const GAP = 11;
const dist = (a: ScreenPoint, b: ScreenPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const closestPair = (pts: ScreenPoint[]) => {
  let least = Infinity;
  for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) least = Math.min(least, dist(pts[i], pts[j]));
  return least;
};
const middle = (pts: ScreenPoint[]) => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("1. a marker with no neighbour is not moved", () => {
  const pts = [{ x: 10, y: 10 }, { x: 40, y: 10 }, { x: 10, y: 60 }];
  assert.deepEqual(spreadOverlaps(pts, GAP), pts);
  assert.deepEqual(spreadOverlaps([], GAP), []);
  assert.deepEqual(spreadOverlaps([{ x: 3, y: 4 }], GAP), [{ x: 3, y: 4 }]);
  // Exactly the gap apart is apart enough.
  assert.deepEqual(spreadOverlaps([{ x: 0, y: 0 }, { x: GAP, y: 0 }], GAP), [{ x: 0, y: 0 }, { x: GAP, y: 0 }]);
  // The input is not changed.
  const same = [{ x: 5, y: 5 }, { x: 5, y: 5 }];
  spreadOverlaps(same, GAP);
  assert.deepEqual(same, [{ x: 5, y: 5 }, { x: 5, y: 5 }]);
});

test("2. two operators in one city sit left and right of it, a marker apart", () => {
  // The owner's report: Waymo under Tesla's marker in the Bay Area.
  const out = spreadOverlaps([{ x: 100, y: 50 }, { x: 100, y: 50 }], GAP);
  assert.deepEqual(out, [{ x: 100 - GAP / 2, y: 50 }, { x: 100 + GAP / 2, y: 50 }]);
  near(dist(out[0], out[1]), GAP);
  // Near, not on top: still a pair, around the point between them.
  const close = spreadOverlaps([{ x: 100, y: 50 }, { x: 104, y: 53 }], GAP);
  near(dist(close[0], close[1]), GAP);
  assert.deepEqual(middle(close), { x: 102, y: 51.5 });
  // The first in the input is the one on the left.
  assert.ok(close[0].x < close[1].x);
});

test("3. three or more go on a ring, every marker clear of every other", () => {
  for (let n = 3; n <= 12; n++) {
    const pile = Array.from({ length: n }, () => ({ x: 200, y: 120 }));
    const out = spreadOverlaps(pile, GAP);
    assert.ok(closestPair(out) >= GAP - 1e-9, `${n} markers: two are ${closestPair(out).toFixed(2)} apart`);
    const mid = middle(out);
    near(mid.x, 200);
    near(mid.y, 120);
    // The first is at the top of the ring, and the ring is no wider than it has to be.
    assert.ok(out[0].y < 120 && Math.abs(out[0].x - 200) < 1e-9);
    const radius = dist(out[0], { x: 200, y: 120 });
    near(radius, GAP / (2 * Math.sin(Math.PI / n)));
    assert.ok(radius <= GAP * 2.1, `${n} markers move ${radius.toFixed(1)}px from the city`);
  }
});

test("4. a chain of near neighbours is one group, and separate groups do not touch each other's markers", () => {
  // a and c are not near each other, but each is near b.
  const chain = spreadOverlaps([{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 16, y: 0 }], GAP);
  assert.ok(closestPair(chain) >= GAP - 1e-9);
  // San Francisco, San Jose and one more on San Francisco's point; Las Vegas far away with two.
  const pts = [{ x: 50, y: 50 }, { x: 57, y: 55 }, { x: 50, y: 50 }, { x: 160, y: 70 }, { x: 160, y: 70 }, { x: 300, y: 300 }];
  const out = spreadOverlaps(pts, GAP);
  assert.ok(closestPair(out) >= GAP - 1e-9);
  assert.deepEqual(out[5], { x: 300, y: 300 });
  assert.deepEqual([out[3], out[4]], [{ x: 160 - GAP / 2, y: 70 }, { x: 160 + GAP / 2, y: 70 }]);
  // The same input gives the same picture.
  assert.deepEqual(spreadOverlaps(pts, GAP), out);
});

test("5. the landscape map uses it, at load and after each zoom, in a fixed order", () => {
  const map = readFileSync("components/landscape/OperatorMap.tsx", "utf8");
  // Since lane 47 it groups: one marker per operator within a group (test-world-view.ts).
  assert.ok(map.includes("groupOverlaps(") && map.includes("ordered.map((c) => c.program_slug)") && map.includes("MARKER.gap"));
  assert.ok(map.includes("a.program_slug.localeCompare(b.program_slug) || a.name.localeCompare(b.name)"));
  assert.ok(map.includes('map.addSource("ops", { type: "geojson", data: placed() })'));
  assert.ok(map.includes('map.on("zoomend", () => {') && map.includes("setData(placed())"));
  // The state shading still reads each city's true point, not the moved one.
  const shading = map.slice(map.indexOf("addStateFill("), map.indexOf("const ordered"));
  assert.ok(shading.includes("latitude: c.latitude") && shading.includes("longitude: c.longitude"));
});

test("6. the markers are a little smaller, and the gap is one marker and a pixel of air", () => {
  // Before 2026-12-28: filled 6.5, ringed 5.5 with a 2px stroke, halo 9.
  assert.deepEqual(MARKER, { filled: 5, ringCore: 3.5, ringStroke: 1.5, thinCore: 4, thinStroke: 1, halo: 7, gap: 11 });
  assert.equal(MARKER.ringCore + MARKER.ringStroke, MARKER.filled, "a ringed marker is as wide as a filled one");
  assert.equal(MARKER.thinCore + MARKER.thinStroke, MARKER.filled, "and so is a thin-ringed one");
  assert.equal(MARKER.gap, MARKER.filled * 2 + 1);
  const map = readFileSync("components/landscape/OperatorMap.tsx", "utf8");
  assert.ok(map.includes('"circle-radius": MARKER.halo'));
  assert.ok(map.includes('"circle-radius": ["case", ["==", ["get", "isPublic"], 1], MARKER.filled, MARKER.ringCore]'));
  assert.ok(map.includes('"circle-stroke-width": ["case", ["==", ["get", "isPublic"], 1], 0, MARKER.ringStroke]'));
  assert.ok(!/"circle-radius": (9|\["case"[^\]]*6\.5)/.test(map));
});

test("7. on the landscape page the map comes straight after the opening, and says markers can be moved", () => {
  const page = readFileSync("app/(public)/landscape/page.tsx", "utf8");
  const order = ['<Heading level={1}>The landscape</Heading>', 'id="map"', 'id="operators"', 'id="supervision"', 'id="regulatory"', 'id="international"'].map((s) => page.indexOf(s));
  // The "How to read this page" section was removed at the owner's instruction (2026-12-29, lane 70a); its terms line stays as small print.
  assert.ok(!page.includes("How to read this page") && !page.includes('id="method"') && page.includes('<Term term="disclosure_quality">'));
  // No link is left pointing at a removed section (Codex review, pull request 189). The earnings method lives on the methodology page.
  for (const f of ["app/(public)/methodology/page.tsx", "app/(public)/earnings/[slug]/page.tsx", "app/(public)/earnings/page.tsx"]) {
    const src = readFileSync(f, "utf8");
    assert.ok(!src.includes("/earnings#method") && !src.includes("/landscape#method"), f);
  }
  assert.ok(readFileSync("app/(public)/methodology/page.tsx", "utf8").includes('id="earnings-quotes"') && readFileSync("app/(public)/earnings/[slug]/page.tsx", "utf8").includes('href="/methodology#earnings-quotes"'));
  assert.ok(order.every((i) => i >= 0), "every section is still there");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "the map is the first section after the opening");
  assert.equal(page.split('id="map"').length, 2, "the map section is there once");
  // The paragraph above the map, which said markers are set beside each other, was removed (the owner, 2026-12-29, lane 70c).
  assert.ok(!page.includes("Where markers would overlap") && page.includes("<OperatorMapClient"));
  // The list of cities under the map moved with it.
  const mapSection = page.slice(page.indexOf('id="map"'), page.indexOf('id="operators"'));
  assert.ok(mapSection.includes("<OperatorMapClient cities={allCities}") && mapSection.includes("<MapCityList"));
});

test("8. on a map: a city that is not moved keeps its exact coordinates, and a moved one comes back through the map's own projection", () => {
  // A stand-in map: 15 pixels to a degree, north up.
  const project = ([lng, lat]: [number, number]) => ({ x: (lng + 130) * 15, y: (50 - lat) * 15 });
  const unproject = ([x, y]: [number, number]) => ({ lng: x / 15 - 130, lat: 50 - y / 15 });
  const cities = [
    { name: "San Francisco, one operator", longitude: -122.42, latitude: 37.77 },
    { name: "San Francisco, another", longitude: -122.42, latitude: 37.77 },
    { name: "Phoenix", longitude: -112.07, latitude: 33.45 },
  ];
  const at = spreadOnMap(cities, project, unproject);
  assert.deepEqual(at[2], [-112.07, 33.45], "exactly as given, with no trip through the projection");
  // The pair is one gap apart on screen, either side of the city.
  const [a, b] = [project(at[0]), project(at[1])];
  near(Math.hypot(a.x - b.x, a.y - b.y), MARKER.gap);
  near((at[0][0] + at[1][0]) / 2, -122.42);
  near(at[0][1], 37.77);
  // Zoomed in eight times, the two are still a marker apart on screen and far closer on the ground.
  const closer = spreadOnMap(cities, ([lng, lat]) => ({ x: (lng + 130) * 120, y: (50 - lat) * 120 }), ([x, y]) => ({ lng: x / 120 - 130, lat: 50 - y / 120 }));
  near(Math.abs(closer[0][0] - closer[1][0]), Math.abs(at[0][0] - at[1][0]) / 8);
  // San Francisco and San Jose come apart on their own once zoomed in: neither is moved.
  const bay = [{ longitude: -122.42, latitude: 37.77 }, { longitude: -121.89, latitude: 37.34 }];
  assert.notDeepEqual(spreadOnMap(bay, project, unproject), [[-122.42, 37.77], [-121.89, 37.34]]);
  assert.deepEqual(spreadOnMap(bay, ([lng, lat]) => ({ x: (lng + 130) * 120, y: (50 - lat) * 120 }), unproject), [[-122.42, 37.77], [-121.89, 37.34]]);
});

test("9. the deep dive maps match the landscape map: same sizes, same spreading", () => {
  // Owner, 2026-12-28: "Yeah i want them matched."
  const files = { waymo: "components/operations/CoverageMap.tsx", teslaAndZoox: "components/deepdive/DeepDiveMap.tsx", landscape: "components/landscape/OperatorMap.tsx" };
  for (const [name, file] of Object.entries(files)) {
    const src = readFileSync(file, "utf8");
    // A deep dive map shows one operator, so each city keeps its own marker. The landscape map groups by operator.
    if (name === "landscape") assert.ok(src.includes('import { MARKER, groupOverlaps } from "@/lib/marker-spread";') && src.includes("groupOverlaps("), name);
    else assert.ok(src.includes('import { MARKER, spreadOnMap } from "@/lib/marker-spread";') && src.includes("spreadOnMap(ordered, (p) => map.project(p), (p) => map.unproject(p))"), `${name} spreads`);
    assert.ok(src.includes('map.on("zoomend", () => {') && src.includes("setData("), `${name} spreads again after a zoom`);
    assert.ok(src.includes('"circle-radius": MARKER.halo'), `${name} halo`);
    assert.ok(src.includes("MARKER.filled") && src.includes("MARKER.ringStroke"), `${name} sizes`);
    // No size written out by hand: the old 9, 6.5 and 5.5 are gone.
    assert.ok(!/"circle-radius": (9|4\.5)\b/.test(src) && !/\b6\.5, 5\.5\b/.test(src), `${name} has an old size`);
  }
  const waymo = readFileSync(files.waymo, "utf8");
  // Live and announced cities are spread as one set, so an announced marker does not sit under a live one.
  assert.ok(waymo.includes("const ordered = [...validCities].sort((a, b) => a.name.localeCompare(b.name));"));
  assert.ok(waymo.includes('map.getSource("city-points")') && waymo.includes('map.getSource("announced-points")'));
  // A service area is still drawn at the city's true point and true size.
  assert.ok(waymo.includes("circlePolygon(city.longitude, city.latitude, sqMiToRadiusMeters(city.service_area_sq_mi))"));
  // On every map the state shading reads true points.
  for (const file of Object.values(files)) {
    const src = readFileSync(file, "utf8");
    const shading = src.slice(src.indexOf("addStateFill("), src.indexOf("addStateFill(") + 400);
    assert.ok(shading.includes("latitude: c.latitude") && shading.includes("longitude: c.longitude"), file);
  }
});

test("10. on each deep dive the map is above the lists of cities", () => {
  // Waymo: the map, then the list under it, then the cities by launch date, then the California chart.
  const waymo = readFileSync("components/sections/Operations.tsx", "utf8");
  const w = ["<CoverageMapClient name={name} cities={mapCities} />", "<MapCityList cities={mapCities", "<CityLaunchTimeline cities={timelineCities} />", "<QuarterlyTripsChart data={cpucChartData} />"].map((s) => waymo.indexOf(s));
  assert.ok(w.every((i) => i >= 0));
  assert.deepEqual([...w].sort((a, b) => a - b), w);
  // Tesla and Zoox: the map, then when each city opened, then the cities by status.
  const other = readFileSync("components/deepdive/OperatorDeepDive.tsx", "utf8");
  const o = ["<DeepDiveMapClient", "<CityLaunchTimeline cities={dated} />", "<CityGroups groups={groups} />"].map((s) => other.indexOf(s));
  assert.ok(o.every((i) => i >= 0));
  assert.deepEqual([...o].sort((a, b) => a - b), o);
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall marker spread tests passed");
