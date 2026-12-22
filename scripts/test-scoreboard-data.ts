// scripts/test-scoreboard-data.ts
// Offline tests for the scoreboard's real-data mapping
// (plans/lane-1-scoreboard-live.md). Pure functions, no database.
// Run with: npx tsx scripts/test-scoreboard-data.ts

import { strict as assert } from "assert";
import {
  asOfRange,
  EMERGING_PROGRAMS,
  hasUsableSource,
  isStale,
  programsToScoreboardInput,
  RANKED_PROGRAMS,
  snapshotToCells,
  staleCellKeys,
  tierForQuality,
  withheldMeasures,
  type ProgramForScoreboard,
  type SnapshotForScoreboard,
} from "@/lib/scoreboard-data";
import { buildScoreboard } from "@/lib/scoreboard";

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

const snap = (over: Partial<SnapshotForScoreboard> = {}): SnapshotForScoreboard => ({
  snapshot_date: "2026-08-15",
  vehicle_count: 100,
  cities_serving_public: 3,
  autonomous_miles_cumulative: 1000,
  weekly_rides: 50,
  supervision: "driverless",
  disclosure_quality: "company_disclosed",
  source_url: "https://example.com/source",
  ...over,
});
const program = (slug: string, snapshot: SnapshotForScoreboard | null = snap()): ProgramForScoreboard => ({
  slug,
  display_name: slug.toUpperCase(),
  snapshot,
});

test("1. each disclosure_quality maps to its tier; an unknown value throws", () => {
  assert.equal(tierForQuality("regulatory"), "regulatory");
  assert.equal(tierForQuality("company_disclosed"), "company_disclosed");
  assert.equal(tierForQuality("earnings_disclosed"), "company_disclosed");
  assert.equal(tierForQuality("press_reported"), "press_reported");
  assert.equal(tierForQuality("estimated"), "community_tracked");
  assert.throws(() => tierForQuality("rumoured"), /unknown disclosure_quality/);
  assert.throws(() => snapshotToCells(snap({ disclosure_quality: "" })), /unknown disclosure_quality/);
});

test("2. columns map to measures, and a null column is a null cell, never zero", () => {
  const cells = snapshotToCells(snap({ vehicle_count: null, weekly_rides: 0 }));
  assert.deepEqual(cells.fleet_size, { value: null, asOf: null, tier: null, sourceUrl: null });
  assert.deepEqual(cells.cities_live, { value: 3, asOf: "2026-08-15", tier: "company_disclosed", sourceUrl: "https://example.com/source" });
  assert.equal(cells.driverless_miles.value, 1000);
  // A disclosed zero stays a zero with its date and source.
  assert.deepEqual(cells.paid_rides, { value: 0, asOf: "2026-08-15", tier: "company_disclosed", sourceUrl: "https://example.com/source" });
});

test("3. only the six ranked slugs become columns; emerging are separate; unknown is ignored", () => {
  const all = [...EMERGING_PROGRAMS, "didi", ...[...RANKED_PROGRAMS].reverse()].map((s) => program(s));
  const input = programsToScoreboardInput(all);
  assert.deepEqual(input.ranked.map((o) => o.slug), [...RANKED_PROGRAMS]);
  assert.deepEqual(input.emerging.map((o) => o.slug), [...EMERGING_PROGRAMS]);
  assert.deepEqual(input.missing, []);
  assert.equal(input.ranked[0].name, "WAYMO-ONE");
  // A program the database does not have is reported, not invented.
  const partial = programsToScoreboardInput([program("zoox"), program("avride")]);
  assert.deepEqual(partial.ranked.map((o) => o.slug), ["zoox"]);
  assert.deepEqual(partial.emerging.map((o) => o.slug), ["avride"]);
  assert.equal(partial.missing.length, RANKED_PROGRAMS.length + EMERGING_PROGRAMS.length - 2);
  assert.ok(partial.missing.includes("waymo-one") && !partial.missing.includes("zoox"));
});

test("4. a ranked program with no snapshot is four not-disclosed cells", () => {
  const input = programsToScoreboardInput([program("weride", null)]);
  const cells = Object.values(input.ranked[0].cells);
  assert.equal(cells.length, 4);
  assert.ok(cells.every((c) => c.value === null && c.asOf === null && c.tier === null && c.sourceUrl === null));
  assert.equal(input.supervision.weride, null);
  const board = buildScoreboard(input.ranked);
  assert.equal(board.columns[0].disclosedCount, 0);
  assert.equal(board.columns[0].isOverallLeader, false);
});

test("5. stale rule: 120 days is not stale, 121 is; the reference date is a parameter", () => {
  // 2026-08-15 + 120 days = 2026-12-13.
  assert.equal(isStale("2026-08-15", "2026-12-13"), false);
  assert.equal(isStale("2026-08-15", "2026-12-14"), true);
  assert.equal(isStale("2026-08-15", "2026-08-15"), false);
  assert.equal(isStale("2026-12-20", "2026-12-14"), false, "a date after the reference is not stale");
  assert.equal(isStale("2026-08-15", "2026-08-20", 4), true, "the threshold is a parameter");
  assert.throws(() => isStale("last August", "2026-12-14"), /not an ISO date/);
  const input = programsToScoreboardInput([
    program("zoox", snap({ snapshot_date: "2026-08-15", weekly_rides: null })),
    program("weride", snap({ snapshot_date: "2026-11-01" })),
  ]);
  // Only disclosed cells can be stale; zoox has no paid_rides figure.
  assert.deepEqual(staleCellKeys(input.ranked, "2026-12-22"), ["zoox:fleet_size", "zoox:cities_live", "zoox:driverless_miles"]);
});

test("6. an estimated figure cannot lead a row", () => {
  const input = programsToScoreboardInput([
    program("zoox", snap({ vehicle_count: 9000, disclosure_quality: "estimated" })),
    program("weride", snap({ vehicle_count: 2200, disclosure_quality: "earnings_disclosed" })),
  ]);
  const board = buildScoreboard(input.ranked);
  const fleet = board.rows.find((r) => r.measure === "fleet_size")!;
  assert.deepEqual(fleet.leaders, ["weride"]);
  assert.equal(fleet.cells.find((c) => c.slug === "zoox")!.cell.tier, "community_tracked");
});

test("7. the as-of range comes from the disclosed cells", () => {
  const input = programsToScoreboardInput([
    program("zoox", snap({ snapshot_date: "2026-05-18" })),
    program("weride", snap({ snapshot_date: "2026-08-12" })),
    // All columns null: its date must not count, it discloses nothing.
    program("pony-ai", snap({ snapshot_date: "2024-01-01", vehicle_count: null, cities_serving_public: null, autonomous_miles_cumulative: null, weekly_rides: null })),
    program("apollo-go", null),
  ]);
  assert.deepEqual(asOfRange(input.ranked), { oldest: "2026-05-18", newest: "2026-08-12" });
  assert.equal(asOfRange(programsToScoreboardInput([program("zoox", null)]).ranked), null);
});

test("8. a figure from an unsourced snapshot is withheld: not shown, not ranked, and reported", () => {
  for (const source_url of [null, "", "   ", "see press release", "ftp://example.com/x"]) {
    const s = snap({ source_url, vehicle_count: 9000 });
    assert.equal(hasUsableSource(s), false, String(source_url));
    assert.ok(Object.values(snapshotToCells(s)).every((c) => c.value === null && c.sourceUrl === null), String(source_url));
  }
  assert.equal(hasUsableSource(snap({ source_url: " https://example.com/a " })), true);
  assert.equal(snapshotToCells(snap({ source_url: " https://example.com/a " })).fleet_size.sourceUrl, "https://example.com/a");
  const input = programsToScoreboardInput([
    // The largest fleet figure, but unsourced: it must not lead.
    program("zoox", snap({ source_url: null, vehicle_count: 9000, weekly_rides: null })),
    program("weride", snap({ vehicle_count: 2200 })),
  ]);
  assert.deepEqual(input.withheld, ["zoox:fleet_size", "zoox:cities_live", "zoox:driverless_miles"]);
  const board = buildScoreboard(input.ranked);
  assert.deepEqual(board.rows.find((r) => r.measure === "fleet_size")!.leaders, ["weride"]);
  assert.equal(board.columns.find((c) => c.slug === "zoox")!.disclosedCount, 0);
  // Withheld cells have no date, so they are neither stale nor in the range.
  assert.deepEqual(staleCellKeys(input.ranked, "2030-01-01").filter((k) => k.startsWith("zoox")), []);
  assert.deepEqual(withheldMeasures(snap()), []);
  assert.deepEqual(withheldMeasures(null), []);
});

test("supervision is carried for the miles-row note", () => {
  const input = programsToScoreboardInput([program("tesla-robotaxi", snap({ supervision: "mixed" })), program("waymo-one")]);
  assert.deepEqual(input.supervision, { "waymo-one": "driverless", "tesla-robotaxi": "mixed" });
});

if (failures > 0) {
  console.error(`\n${failures} scoreboard data test(s) failed`);
  process.exit(1);
}
console.log("\nAll scoreboard data tests passed");
