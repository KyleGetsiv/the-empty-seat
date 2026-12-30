// The figures above the button in the Waymo deep dive's Financials section
// (lane 68b). No database, no network.
// Run: npx tsx scripts/test-financial-ribbon.ts
// Plan: plans/lane-68-financials-ribbon.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { ribbonTiles, trailingYearRevenue } from "@/lib/waymo-financial-ribbon";
import { ridesBetween, dayNumber, runRate, showDollars, type RideDisclosure } from "@/lib/waymo-revenue";
import { START, unitStatement, type UnitVehicle } from "@/lib/waymo-unit-economics";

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

const point = (asOf: string, weeklyRides: number) => ({ asOf, weeklyRides }) as unknown as RideDisclosure;
const POINTS = [point("2025-06-01", 250000), point("2025-12-01", 450000), point("2026-12-01", 925000)];
const car = (name: string, cost: number) => ({ name, cost, costText: "", estimateBy: null, source: { url: "u", label: "l", tierWord: null } }) as UnitVehicle;
const CARS = [car("Jaguar I-PACE", 200000), car("Ojai", 125000)];
const RIDES = { value: 30, asOf: "Nov 2026" };

test("1. each tile is the financials page's own arithmetic at its starting inputs", () => {
  const tiles = ribbonTiles(POINTS, CARS, RIDES);
  assert.deepEqual(tiles.map((t) => t.key), ["runRate", "trailingYear", "payback", "leftPerRide"]);
  assert.equal(tiles[0].value, showDollars(runRate(POINTS[2], 20)));
  assert.equal(tiles[0].value, "$962M");
  const to = dayNumber("2026-12-01");
  assert.equal(tiles[1].value, showDollars(ridesBetween(to - 365, to, POINTS) * 20));
  // The cheaper vehicle pays for itself sooner, whatever order the vehicles come in.
  const ojai = unitStatement(30, 125000, START);
  assert.equal(tiles[2].value, `${(ojai.paybackYears as number).toFixed(1)} years`);
  assert.ok(tiles[2].basis.startsWith("Ojai") && tiles[3].basis.startsWith("Ojai"));
  assert.equal(tiles[3].value, `$${(ojai.afterDepreciation / (30 * 365)).toFixed(2)}`);
  assert.equal(ribbonTiles(POINTS, [...CARS].reverse(), RIDES)[2].basis, tiles[2].basis);
});

test("2. a tile whose inputs are not on file is left out, never filled", () => {
  assert.deepEqual(ribbonTiles([], [], null), []);
  assert.deepEqual(ribbonTiles(POINTS, [], RIDES).map((t) => t.key), ["runRate", "trailingYear"]);
  assert.deepEqual(ribbonTiles(POINTS, CARS, null).map((t) => t.key), ["runRate", "trailingYear"]);
  // Ride counts that do not reach back a full year give no twelve-month figure.
  assert.equal(trailingYearRevenue(POINTS.slice(1), 20) !== null, true);
  assert.equal(trailingYearRevenue([point("2026-06-01", 500000), point("2026-12-01", 925000)], 20), null);
  assert.deepEqual(ribbonTiles([point("2026-12-01", 925000)], CARS, RIDES).map((t) => t.key), ["runRate", "payback", "leftPerRide"]);
  // A vehicle that never pays for itself gives no payback tile.
  assert.deepEqual(ribbonTiles(POINTS, CARS, { value: 1, asOf: "Nov 2026" }).map((t) => t.key), ["runRate", "trailingYear"]);
});

test("3. the tiles use a finance reader's terms and claim nothing after overhead", () => {
  const tiles = ribbonTiles(POINTS, CARS, RIDES);
  assert.deepEqual(tiles.map((t) => t.label), ["Run-rate revenue", "LTM revenue", "Payback period", "Contribution per $20 ride"]);
  const shown = tiles.map((t) => `${t.label} ${t.basis}`).join(" ").toLowerCase();
  assert.ok(!/net (income|profit)|ebitda|gross (profit|margin)|operating income/.test(shown));
  assert.ok(shown.includes("on contribution profit") && shown.includes("after depreciation"));
});

test("4. the Waymo page reads what the financials page reads, and the ribbon stays off the scoreboard and the data files", () => {
  const page = readFileSync("app/(public)/waymo/page.tsx", "utf8");
  assert.ok(page.includes("getWaymoRevenueBuild()") && page.includes("getWaymoUtilization(build.used)") && page.includes("ribbonTiles(build.used, unitVehicles(vehicles), unitRides(use.points))"));
  const teaser = readFileSync("components/sections/WaymoFinancialsTeaser.tsx", "utf8");
  assert.ok(teaser.includes("{tiles.length > 0 && (") && teaser.includes('<span className="text-muted">model</span>') && teaser.includes("font-normal"));
  assert.ok(!/MACHINE_FILES[^;]*ribbon/.test(readFileSync("lib/site-map.ts", "utf8")));
  for (const f of ["lib/scoreboard.ts", "lib/changelog.ts", "components/scoreboard/Scoreboard.tsx"]) assert.ok(!readFileSync(f, "utf8").includes("financial-ribbon"), f);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall financial ribbon tests passed");
