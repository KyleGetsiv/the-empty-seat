// The landscape map's World view: countries shaded by the states' rule, one
// marker per operator where cities crowd, and a switch between the two views.
// No browser, no map.
// Run: npx tsx scripts/test-world-view.ts
// Plan: plans/lane-47-world-view.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { boundsOf, computeCountryTiers, countryFillExpression, countsForCountry } from "@/lib/country-tiers";
import { leadStatus, markerLabel, markerNote } from "@/lib/landscape-markers";
import { MARKER, groupOverlaps, type MarkerGroup } from "@/lib/marker-spread";
import { NO_TIER_COLOR, STATE_TIER_COLORS, pointInGeometry, supervisionCountsAsDriverless } from "@/lib/state-tiers";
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

const GAP = MARKER.gap;
const closest = (g: MarkerGroup[]) => {
  let least = Infinity;
  for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) least = Math.min(least, Math.hypot(g[a].at.x - g[b].at.x, g[a].at.y - g[b].at.y));
  return least;
};

test("1. a country takes the highest tier any of its cities has reached, by the states' rule", () => {
  const tiers = computeCountryTiers([
    { status: "public", country: "CN" },
    { status: "announced", country: "CN" },
    { status: "waitlist", country: "AE" },
    { status: "employee", country: "CH" },
    { status: "announced", country: "GB" },
    { status: "paused", country: "JP" },
    { status: "announced", country: "US" },
    { status: "public", country: "us" },
  ]);
  assert.deepEqual(tiers, { CN: 3, AE: 2, CH: 2, GB: 1, JP: 1, US: 3 });
  // The United States is one country here: its most advanced city decides (owner's choice, 2026-12-28).
  assert.equal(tiers.US, 3);
  // A program with a safety operator or a human driver shades nothing, as on the state view.
  assert.deepEqual(computeCountryTiers([{ status: "public", country: "US", driverless: false }, { status: "public", country: "HR", driverless: supervisionCountsAsDriverless("safety_operator") }]), {});
  assert.deepEqual(computeCountryTiers([{ status: "public", country: "CN", driverless: supervisionCountsAsDriverless("mixed") }]), { CN: 3 });
  // A row with no usable country, or a status that means nothing, shades nothing. Nothing is guessed.
  assert.deepEqual(computeCountryTiers([{ status: "public", country: null }, { status: "public", country: "China" }, { status: "public", country: "" }, { status: "rumoured", country: "CN" }]), {});
  assert.deepEqual(computeCountryTiers([]), {});
});

test("1b. a program that is driverless in some markets and not others shades no country", () => {
  // Codex, on the first cut: Pony.ai is "mixed", driverless in China and with safety operators in Zagreb.
  // Counting "mixed" as driverless shaded Croatia "driverless, open to the public" on the strength of Guangzhou.
  assert.equal(countsForCountry("driverless", false), true);
  assert.equal(countsForCountry("driverless", undefined), true);
  assert.equal(countsForCountry("mixed", false), false);
  assert.equal(countsForCountry("safety_operator", false), false);
  assert.equal(countsForCountry(null, false), false);
  assert.equal(countsForCountry(undefined, undefined), false);
  // Nor a city where a human drives every car, whatever the program is.
  assert.equal(countsForCountry("driverless", true), false);
  const supervision: Record<string, "driverless" | "mixed" | "safety_operator"> = { "waymo-one": "driverless", "apollo-go": "driverless", "pony-ai": "mixed", weride: "mixed", "tesla-robotaxi": "mixed", avride: "safety_operator" };
  const rows: [string, string, string, boolean?][] = [
    ["pony-ai", "HR", "public"], ["pony-ai", "CN", "public"], ["weride", "SA", "public"], ["weride", "AE", "public"], ["apollo-go", "CN", "public"], ["apollo-go", "AE", "waitlist"],
    ["waymo-one", "US", "public"], ["waymo-one", "GB", "announced"], ["tesla-robotaxi", "US", "public", true], ["avride", "US", "public"],
  ];
  const tiers = computeCountryTiers(rows.map(([program, country, status, human]) => ({ country, status, driverless: countsForCountry(supervision[program], human) })));
  assert.deepEqual(tiers, { CN: 3, AE: 2, US: 3, GB: 1 }, "Croatia and Saudi Arabia are left unshaded; China is shaded by Apollo Go alone");
  // The stricter rule is this view's only: the state view still counts "mixed", as it has since lane 28.
  assert.equal(supervisionCountsAsDriverless("mixed"), true);
  const client = readFileSync("components/landscape/OperatorMapClient.tsx", "utf8");
  assert.ok(client.includes("Only programs that are driverless in every market on record shade a country."));
  // The paragraph that said this above the map was removed (the owner, 2026-12-29, lane 70c). The rule itself is tested above; the page no longer narrates it.
  assert.ok(!readFileSync("app/(public)/landscape/page.tsx", "utf8").includes("Deployments by operator"));
});

test("2. the fill is a match on the outline file's code, in the states' three shades", () => {
  assert.deepEqual(countryFillExpression({ CN: 3, GB: 1 }), ["match", ["get", "iso"], "CN", STATE_TIER_COLORS[3], "GB", STATE_TIER_COLORS[1], NO_TIER_COLOR]);
  assert.equal(countryFillExpression({}), NO_TIER_COLOR);
});

test("3. the outline file has a shape for every country a city is in, and each city sits inside its own", () => {
  const file = JSON.parse(readFileSync("public/world-countries.json", "utf8")) as GeoJSON.FeatureCollection;
  const byIso = new Map(file.features.map((f) => [(f.properties as { iso: string }).iso, f]));
  assert.equal(byIso.size, file.features.length, "one shape per code");
  assert.ok(file.features.length > 200);
  for (const f of file.features) {
    const p = f.properties as Record<string, unknown>;
    assert.deepEqual(Object.keys(p).sort(), ["iso", "name"]);
    assert.match(String(p.iso), /^[A-Z]{2}$/);
    assert.ok(f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon");
  }
  // Every country on a city row in the seed and data files, with one city in each as a check of the shapes.
  const cities: [string, string, number, number][] = [
    ["US", "Phoenix", 33.45, -112.07], ["CN", "Wuhan", 30.59, 114.3], ["AE", "Abu Dhabi", 24.45, 54.38], ["SA", "Riyadh", 24.71, 46.68], ["HR", "Zagreb", 45.81, 15.98],
    ["GB", "London", 51.5, -0.12], ["CH", "Zurich", 47.37, 8.54], ["JP", "Tokyo", 35.68, 139.69],
    // Small places the coarse set leaves out, taken from the finer one.
    ["HK", "Hong Kong", 22.42, 114.12], ["SG", "Singapore", 1.35, 103.82],
  ];
  for (const [iso, name, lat, lng] of cities) {
    const shape = byIso.get(iso);
    assert.ok(shape, `no shape for ${iso}`);
    assert.ok(pointInGeometry(lng, lat, shape.geometry), `${name} is not inside the shape for ${iso}`);
  }
  // The file is small enough to fetch when the World view opens.
  assert.ok(readFileSync("public/world-countries.json").length < 260_000);
  const layer = readFileSync("lib/country-fill-layer.ts", "utf8");
  assert.ok(layer.includes('export const COUNTRIES_URL = "/world-countries.json";') && layer.includes("computeCountryTiers(cities)") && layer.includes("countryFillExpression(tiers)"));
});

test("4. where cities crowd, each operator gets one marker for its cities there", () => {
  // The Bay Area far out: Waymo in two cities, Tesla and Zoox in one each, all within a few pixels.
  const pts = [{ x: 50, y: 50 }, { x: 55, y: 54 }, { x: 50, y: 50 }, { x: 50, y: 50 }, { x: 200, y: 90 }];
  const keys = ["waymo-one", "waymo-one", "tesla-robotaxi", "zoox", "waymo-one"];
  const g = groupOverlaps(pts, keys, GAP);
  assert.deepEqual(g.map((m) => [keys[m.members[0]], m.members, m.moved]), [["waymo-one", [0, 1], true], ["tesla-robotaxi", [2], true], ["zoox", [3], true], ["waymo-one", [4], false]]);
  assert.ok(closest(g) >= GAP - 1e-9, "no two markers touch");
  // The lone city is exactly where it was.
  assert.deepEqual(g[3].at, { x: 200, y: 90 });
  // One operator with several cities close together: one marker, at their middle.
  const one = groupOverlaps([{ x: 10, y: 10 }, { x: 16, y: 10 }, { x: 13, y: 16 }], ["waymo-one", "waymo-one", "waymo-one"], GAP);
  assert.deepEqual(one, [{ at: { x: 13, y: 12 }, members: [0, 1, 2], moved: true }]);
  // Two operators: side by side around the middle, the first in the input on the left.
  const two = groupOverlaps([{ x: 100, y: 40 }, { x: 100, y: 40 }], ["a", "b"], GAP);
  assert.deepEqual(two.map((m) => m.at), [{ x: 100 - GAP / 2, y: 40 }, { x: 100 + GAP / 2, y: 40 }]);
  // Every point is under exactly one marker.
  assert.deepEqual(g.flatMap((m) => m.members).sort((a, b) => a - b), [0, 1, 2, 3, 4]);
  assert.deepEqual(groupOverlaps([], [], GAP), []);
});

test("5. a group whose markers would land on a neighbouring group's joins it, so nothing overlaps", () => {
  // Two piles 14px apart: not neighbours as points, but a ring of five around the first reaches the second.
  const pts = [...Array.from({ length: 5 }, () => ({ x: 100, y: 100 })), { x: 114, y: 100 }, { x: 114, y: 100 }];
  const keys = ["a", "b", "c", "d", "e", "f", "g"];
  const g = groupOverlaps(pts, keys, GAP);
  assert.equal(g.length, 7);
  assert.ok(closest(g) >= GAP - 1e-6, `two markers are ${closest(g).toFixed(2)} apart`);
  // A country's worth of cities on a phone: forty points in a patch, seven operators. Seven markers, none touching.
  const patch = Array.from({ length: 40 }, (_, i) => ({ x: 30 + ((i * 37) % 55), y: 20 + ((i * 17) % 24) }));
  const ops = patch.map((_, i) => `op${i % 7}`);
  const far = groupOverlaps(patch, ops, GAP);
  assert.ok(far.length <= 14, `${far.length} markers for seven operators`);
  assert.ok(closest(far) >= GAP - 1e-6);
  assert.equal(far.reduce((n, m) => n + m.members.length, 0), 40);
  // The same input gives the same picture.
  assert.deepEqual(groupOverlaps(patch, ops, GAP), far);
});

test("6. a marker that stands for several cities says so, and is drawn in its most advanced status", () => {
  const cities = [{ name: "San Jose", status: "waitlist" }, { name: "San Francisco", status: "public" }, { name: "Sacramento", status: "announced" }];
  assert.equal(leadStatus(cities), "public");
  assert.equal(leadStatus([{ name: "A", status: "announced" }, { name: "B", status: "employee" }, { name: "C", status: "waitlist" }]), "waitlist");
  assert.equal(leadStatus([{ name: "A", status: "announced" }]), "announced");
  assert.equal(markerLabel([{ name: "Austin", status: "public" }]), "Austin");
  assert.equal(markerLabel(cities.slice(0, 2)), "San Francisco and San Jose");
  assert.equal(markerLabel(cities), "Sacramento, San Francisco and San Jose");
  assert.equal(markerLabel([...cities, { name: "Los Angeles", status: "public" }, { name: "Phoenix", status: "public" }]), "Los Angeles, Phoenix, Sacramento and 2 more");
  assert.equal(markerNote(cities), "3 cities under this marker. Zoom in to see each.");
  assert.equal(markerNote([cities[0]]), "");
  assert.deepEqual(voiceProblems(markerNote(cities), "line"), []);
});

test("7. the world view opens on the box that holds every city", () => {
  assert.deepEqual(boundsOf([{ longitude: -122.42, latitude: 37.77 }, { longitude: 139.69, latitude: 35.68 }, { longitude: 114.06, latitude: 22.54 }, { longitude: -0.12, latitude: 51.5 }]), [[-122.42, 22.54], [139.69, 51.5]]);
  assert.equal(boundsOf([]), null);
  assert.equal(boundsOf([{ longitude: NaN, latitude: 3 }]), null);
  const map = readFileSync("components/landscape/OperatorMap.tsx", "utf8");
  assert.ok(map.includes('const frame = region === "world" ? boundsOf(cities) : null;') && map.includes("bounds: frame, fitBoundsOptions: { padding: 28, maxZoom: 3 }"));
  // Countries on the world view, states on the United States view, each by its own layer and never both.
  assert.ok(map.includes('if (region === "world") {\n        addCountryFill(') && map.includes('if (region === "us") {\n        addStateFill('));
  assert.ok(map.includes("country: c.country") && map.includes("driverless: countsForCountry(supervisionByProgram?.[c.program_slug] ?? null, c.human_driver)"));
  // The popup is written by the one function every map uses: operator first, city under it, all of it escaped (scripts/test-map-popup.ts).
  assert.ok(map.includes("popupHtml(p.program, p.name, [statusLabel[p.status] ?? p.status, p.notes])"));
  assert.ok(!map.includes("font-weight:600"), "no hand-written popup markup left in the map");
});

test("8. one map with a switch, opening on the United States, and a legend that names what is shaded", () => {
  const client = readFileSync("components/landscape/OperatorMapClient.tsx", "utf8");
  assert.ok(client.includes('useState<View>("us")'), "it opens on the United States");
  assert.ok(client.includes('{ id: "us", label: "United States" }') && client.includes('{ id: "world", label: "World" }'));
  assert.ok(client.includes("aria-pressed={view === v.id}") && client.includes('role="group" aria-label="Map view"'));
  assert.ok(client.includes('const shown = view === "us" ? cities.filter((c) => c.country === "US") : cities;'));
  // A new map per view, and each view's legend reads only that view's tiers.
  assert.ok(client.includes("key={view}") && client.includes("const drawn = tiers[view];") && client.includes("[view]: t"));
  assert.ok(client.includes('heading: "State shading"') && client.includes('heading: "Country shading"') && client.includes("a shaded country can mean one city"));
  // The page has the one map, fed every city, and the old second map is gone.
  const page = readFileSync("app/(public)/landscape/page.tsx", "utf8");
  assert.equal(page.split("<OperatorMapClient").length, 2);
  assert.ok(page.includes("<OperatorMapClient cities={allCities} supervisionByProgram={supervisionByProgram} />"));
  assert.ok(page.includes("<MapCityList cities={allCities.map("), "every city in both views is in the text list");
  assert.ok(!page.includes('region="world"') && !page.includes("usCities"));
  const china = page.slice(page.indexOf('id="international"'), page.indexOf('id="method"'));
  assert.ok(china.includes('<a href="#map"') && china.includes("has a World view with these markets on it."));
  // The legend names what is shaded; the paragraph that repeated it was removed (the owner, 2026-12-29, lane 70c).
  assert.ok(page.includes("Service areas are not drawn: most operators do not disclose them."));
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall world view tests passed");
