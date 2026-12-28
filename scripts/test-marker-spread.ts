// Markers that would overlap on the landscape map are set side by side, and
// the map sits near the top of its page. No browser, no map.
// Run: npx tsx scripts/test-marker-spread.ts
// Plan: plans/lane-45-landscape-map.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { MARKER, spreadOverlaps, type ScreenPoint } from "@/lib/marker-spread";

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
  assert.ok(map.includes("spreadOverlaps(") && map.includes("ordered.map((c) => map.project([c.longitude, c.latitude]))") && map.includes("MARKER.gap"));
  assert.ok(map.includes("a.program_slug.localeCompare(b.program_slug) || a.name.localeCompare(b.name)"));
  assert.ok(map.includes('map.addSource("ops", { type: "geojson", data: placed() })'));
  assert.ok(map.includes('map.on("zoomend", () => {') && map.includes("setData(placed())"));
  // The state shading still reads each city's true point, not the moved one.
  const shading = map.slice(map.indexOf("addStateFill("), map.indexOf("const ordered"));
  assert.ok(shading.includes("latitude: c.latitude") && shading.includes("longitude: c.longitude"));
});

test("6. the markers are a little smaller, and the gap is one marker and a pixel of air", () => {
  // Before 2026-12-28: filled 6.5, ringed 5.5 with a 2px stroke, halo 9.
  assert.deepEqual(MARKER, { filled: 5, ringCore: 3.5, ringStroke: 1.5, halo: 7, gap: 11 });
  assert.equal(MARKER.ringCore + MARKER.ringStroke, MARKER.filled, "a ringed marker is as wide as a filled one");
  assert.equal(MARKER.gap, MARKER.filled * 2 + 1);
  const map = readFileSync("components/landscape/OperatorMap.tsx", "utf8");
  assert.ok(map.includes('"circle-radius": MARKER.halo'));
  assert.ok(map.includes('"circle-radius": ["case", ["==", ["get", "isPublic"], 1], MARKER.filled, MARKER.ringCore]'));
  assert.ok(map.includes('"circle-stroke-width": ["case", ["==", ["get", "isPublic"], 1], 0, MARKER.ringStroke]'));
  assert.ok(!/"circle-radius": (9|\["case"[^\]]*6\.5)/.test(map));
});

test("7. on the landscape page the map comes straight after the opening, and says markers can be moved", () => {
  const page = readFileSync("app/(public)/landscape/page.tsx", "utf8");
  const order = ['<Heading level={1}>The landscape</Heading>', 'id="map"', 'id="operators"', 'id="supervision"', 'id="regulatory"', 'id="international"', 'id="method"'].map((s) => page.indexOf(s));
  assert.ok(order.every((i) => i >= 0), "every section is still there");
  assert.deepEqual([...order].sort((a, b) => a - b), order, "the map is the first section after the opening");
  assert.equal(page.split('id="map"').length, 2, "the map section is there once");
  assert.ok(page.includes("Markers that would overlap are set side by side"));
  // The list of cities under the map moved with it.
  const mapSection = page.slice(page.indexOf('id="map"'), page.indexOf('id="operators"'));
  assert.ok(mapSection.includes('region="us"') && mapSection.includes("<MapCityList"));
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall marker spread tests passed");
