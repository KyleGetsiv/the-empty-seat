// scripts/test-scoreboard.ts
// Offline tests for the scoreboard ordering logic (plans/bakeoff-a-scoreboard.md).
// Pure function, no database or network.
// Run with: npx tsx scripts/test-scoreboard.ts

import { firstSentence } from "@/components/scoreboard/Scoreboard";
import { FIRST_COLUMNS } from "@/lib/scoreboard";
import { strict as assert } from "assert";
import {
  buildScoreboard,
  MEASURES,
  type Measure,
  type ScoreboardCell,
  type ScoreboardOperatorInput,
  type SourceTier,
} from "@/lib/scoreboard";
import { SCOREBOARD_FIXTURE } from "@/lib/scoreboard-fixture";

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

const c = (value: number | null, tier: SourceTier | null = "company_disclosed"): ScoreboardCell => ({
  value,
  tier: value === null ? null : tier,
  asOf: value === null ? null : "2026-10-01",
  sourceUrl: null,
});

// op("x", "X", [fleet, cities, miles, rides]); a bare number is company_disclosed.
function op(slug: string, name: string, vals: (number | null | ScoreboardCell)[]): ScoreboardOperatorInput {
  const cells: Partial<Record<Measure, ScoreboardCell>> = {};
  MEASURES.forEach((m, i) => {
    const v = vals[i];
    cells[m] = typeof v === "object" && v !== null ? v : c(v ?? null);
  });
  return { slug, name, cells };
}

const order = (ops: ScoreboardOperatorInput[]) => buildScoreboard(ops).columns.map((col) => col.slug);
const leaders = (ops: ScoreboardOperatorInput[]) =>
  Object.fromEntries(buildScoreboard(ops).rows.map((r) => [r.measure, r.leaders]));

test("1. a single clear leader per row: leaders, rowsLed, column order", () => {
  const ops = [
    op("c", "Gamma", [10, 1, 1, 1]),
    op("a", "Alpha", [30, 9, 7, 5]),
    op("b", "Beta", [20, 5, 9, 3]),
  ];
  const sb = buildScoreboard(ops);
  assert.deepEqual(sb.rows.map((r) => r.measure), [...MEASURES]);
  assert.deepEqual(leaders(ops), { fleet_size: ["a"], cities_live: ["a"], driverless_miles: ["b"], paid_rides: ["a"] });
  assert.deepEqual(sb.columns.map((col) => [col.slug, col.rowsLed]), [["a", 3], ["b", 1], ["c", 0]]);
  assert.deepEqual(sb.columns.map((col) => col.isOverallLeader), [true, false, false]);
  // Row cells follow column order and carry the leader flag.
  assert.deepEqual(sb.rows[2].cells.map((cell) => [cell.slug, cell.cell.value, cell.isLeader]), [
    ["a", 7, false],
    ["b", 9, true],
    ["c", 1, false],
  ]);
});

test("2. null is not zero: all-null leads nothing and sorts last, even against a 0", () => {
  const ops = [op("n", "Aardvark", [null, null, null, null]), op("z", "Zero", [0, 0, 0, 0])];
  const sb = buildScoreboard(ops);
  assert.deepEqual(order(ops), ["z", "n"]);
  assert.equal(sb.columns[0].rowsLed, 4, "a disclosed 0 leads a row nobody else disclosed");
  assert.equal(sb.columns[1].rowsLed, 0);
  assert.ok(sb.rows.every((r) => r.cells[1].cell.value === null && !r.cells[1].isLeader));
  // A measure with no entry at all is treated the same as an explicit null.
  const missing = buildScoreboard([{ slug: "m", name: "Missing", cells: {} }, op("z", "Zero", [0, 0, 0, 0])]);
  assert.deepEqual(missing.columns.map((col) => col.slug), ["z", "m"]);
  assert.equal(missing.rows[0].cells[1].cell.value, null);
});

test("3. a community_tracked value cannot lead; the next eligible value does", () => {
  const ops = [
    op("x", "Estimated", [c(9000, "community_tracked"), 1, 1, 1]),
    op("y", "Disclosed", [3000, 1, 1, 1]),
  ];
  const sb = buildScoreboard(ops);
  assert.deepEqual(sb.rows[0].leaders, ["y"]);
  const x = sb.rows[0].cells.find((cell) => cell.slug === "x")!;
  assert.equal(x.isLeader, false);
  assert.equal(x.cell.value, 9000, "the estimate is still displayed");
  assert.equal(x.cell.tier, "community_tracked");
  // A community-tracked paid_rides figure does not break a column-order tie either.
  const tie = [
    op("p", "Zed", [null, null, null, c(999, "community_tracked")]),
    op("q", "Abe", [null, null, null, null]),
  ];
  assert.deepEqual(order(tie), ["q", "p"], "falls through to name");
});

test("4. a two-way tie marks both as leaders and counts for each", () => {
  const ops = [op("a", "Alpha", [5, 12, 1, 1]), op("b", "Beta", [4, 12, 2, 2])];
  const sb = buildScoreboard(ops);
  assert.deepEqual(sb.rows[1].leaders.sort(), ["a", "b"]);
  assert.ok(sb.rows[1].cells.every((cell) => cell.isLeader));
  const led = Object.fromEntries(sb.columns.map((col) => [col.slug, col.rowsLed]));
  assert.deepEqual(led, { a: 2, b: 3 });
});

test("5. a row with only null or community-tracked values has no leader", () => {
  const ops = [
    op("a", "Alpha", [null, 3, 1, 1]),
    op("b", "Beta", [c(700, "community_tracked"), 2, 1, 1]),
  ];
  const sb = buildScoreboard(ops);
  assert.deepEqual(sb.rows[0].leaders, []);
  assert.ok(sb.rows[0].cells.every((cell) => !cell.isLeader));
});

test("6. a tie on rowsLed is broken by paid_rides, then by name", () => {
  // Zebra and Banana tie paid_rides at 30, so each leads that row plus one more.
  const ops = [
    op("m", "Mango", [1, 9, 1, 20]),
    op("z", "Zebra", [9, 1, 1, 30]),
    op("b", "Banana", [1, 1, 9, 30]),
  ];
  // rowsLed: Zebra 2 (fleet, rides tie), Banana 2 (miles, rides tie), Mango 1.
  assert.deepEqual(order(ops), ["b", "z", "m"], "equal rowsLed and equal paid_rides fall to name");
  const byRides = [
    op("lo", "Aaa", [9, 1, 1, 10]),
    op("hi", "Zzz", [1, 9, 1, 40]),
    op("mid", "Mmm", [1, 1, 9, 20]),
  ];
  // hi leads cities and rides (2); lo and mid lead one each, ordered by paid_rides.
  assert.deepEqual(order(byRides), ["hi", "mid", "lo"]);
  // No eligible paid_rides sorts after any disclosed paid_rides.
  const nullLast = [op("n", "Aaa", [9, 1, 1, null]), op("v", "Zzz", [1, 9, 1, 0]), op("top", "Top", [1, 1, 9, 5])];
  assert.deepEqual(order(nullLast), ["top", "v", "n"]);
});

test("7. nobody leads any row: no overall leader, order by paid_rides then name", () => {
  const ops = [
    op("b", "Bravo", [null, null, null, c(300, "community_tracked")]),
    op("a", "Alpha", [null, c(5, "community_tracked"), null, null]),
    op("c", "Charlie", [null, null, null, null]),
  ];
  const sb = buildScoreboard(ops);
  assert.ok(sb.columns.every((col) => col.rowsLed === 0 && !col.isOverallLeader));
  assert.deepEqual(sb.columns.map((col) => col.slug), ["a", "b", "c"]);
  assert.deepEqual(buildScoreboard([]), {
    columns: [],
    rows: MEASURES.map((measure) => ({ measure, leaders: [], cells: [] })),
  });
});

test("8. disclosedCount counts only company_disclosed and regulatory cells", () => {
  const ops = [
    op("a", "Alpha", [c(1, "company_disclosed"), c(1, "regulatory"), c(1, "press_reported"), c(1, "community_tracked")]),
    op("b", "Beta", [c(0, "regulatory"), null, null, null]),
    op("c", "Gamma", [c(1, null), null, null, null]),
  ];
  const count = Object.fromEntries(buildScoreboard(ops).columns.map((col) => [col.slug, col.disclosedCount]));
  assert.deepEqual(count, { a: 2, b: 1, c: 0 });
});

test("9. the input is unchanged after the call", () => {
  const ops = [op("c", "Gamma", [10, 1, 1, 1]), op("a", "Alpha", [30, 9, 7, 5]), { slug: "e", name: "Empty", cells: {} }];
  const before = JSON.stringify(ops);
  for (const o of ops) {
    Object.values(o.cells).forEach((cell) => Object.freeze(cell));
    Object.freeze(o.cells);
    Object.freeze(o);
  }
  Object.freeze(ops);
  const sb = buildScoreboard(ops);
  assert.equal(JSON.stringify(ops), before);
  // The result does not hand back the caller's cell objects.
  assert.notEqual(sb.rows[0].cells[0].cell, ops[1].cells.fleet_size);
});

test("the first columns are placed by the owner's choice; the rule orders the rest and still picks the leader", () => {
  assert.deepEqual([...FIRST_COLUMNS], ["waymo-one", "tesla-robotaxi", "zoox"]);
  // By the rule alone: apollo (2 rows), waymo (1), pony (1, fewer rides), then weride, tesla, zoox with none.
  const ops = [
    op("zoox", "Zoox", [null, 1, null, null]),
    op("weride", "WeRide", [50, 2, null, null]),
    op("apollo-go", "Apollo Go", [null, 28, 900, null]),
    op("tesla-robotaxi", "Tesla", [null, 3, null, null]),
    op("pony-ai", "Pony.ai", [900, 4, null, 10]),
    op("waymo-one", "Waymo", [800, 15, 800, 500]),
  ];
  const sb = buildScoreboard(ops);
  assert.deepEqual(sb.columns.map((col) => col.slug), ["waymo-one", "tesla-robotaxi", "zoox", "apollo-go", "pony-ai", "weride"]);
  // Placement changes no count and no bold cell.
  assert.deepEqual(Object.fromEntries(sb.columns.map((col) => [col.slug, col.rowsLed])), { "waymo-one": 1, "tesla-robotaxi": 0, zoox: 0, "apollo-go": 2, "pony-ai": 1, weride: 0 });
  assert.deepEqual(leaders(ops), { fleet_size: ["pony-ai"], cities_live: ["apollo-go"], driverless_miles: ["apollo-go"], paid_rides: ["waymo-one"] });
  // The leader's mark follows rows led, here to the fourth column.
  assert.deepEqual(sb.columns.filter((col) => col.isOverallLeader).map((col) => col.slug), ["apollo-go"]);
  // Row cells follow the same column order.
  for (const row of sb.rows) assert.deepEqual(row.cells.map((cell) => cell.slug), sb.columns.map((col) => col.slug));
  // A first column that is absent leaves no gap, and the others keep their order.
  assert.deepEqual(order(ops.filter((o) => o.slug !== "tesla-robotaxi")), ["waymo-one", "zoox", "apollo-go", "pony-ai", "weride"]);
  // With none of the three present the rule alone decides: two rows each, and paid rides break the tie.
  assert.deepEqual(order(ops.filter((o) => !FIRST_COLUMNS.includes(o.slug))), ["pony-ai", "apollo-go", "weride"]);
});

test("10. the fixture contains no real operator name", () => {
  const text = JSON.stringify(SCOREBOARD_FIXTURE).toLowerCase();
  for (const real of ["waymo", "tesla", "zoox", "baidu", "apollo", "pony", "weride", "nuro", "motional", "avride", "may mobility"]) {
    assert.ok(!text.includes(real), `fixture mentions ${real}`);
  }
  assert.deepEqual(SCOREBOARD_FIXTURE.map((o) => o.name), ["Operator A", "Operator B", "Operator C", "Operator D", "Operator E", "Operator F"]);
  // The fixture exercises what the preview is meant to show.
  const sb = buildScoreboard(SCOREBOARD_FIXTURE);
  assert.equal(sb.columns[0].isOverallLeader, true);
  const cells = sb.rows.flatMap((r) => r.cells);
  assert.ok(cells.some((cell) => cell.cell.value === null), "at least one Not disclosed cell");
  assert.ok(cells.some((cell) => cell.cell.tier === "community_tracked" && !cell.isLeader), "a labeled community cell that does not lead");
  assert.ok(sb.rows.some((r) => r.leaders.length === 2), "a tie");
});

test("the first sentence of a caveat does not stop at an abbreviation", () => {
  assert.equal(firstSentence("'Commercial service' in 15 U.S. cities; the release does not list them. Second sentence."), "'Commercial service' in 15 U.S. cities; the release does not list them.");
  assert.equal(firstSentence("A floor: the source says more. The rest."), "A floor: the source says more.");
  assert.equal(firstSentence("Counted by Uber Technologies Inc. in its release. More."), "Counted by Uber Technologies Inc. in its release.");
  assert.equal(firstSentence("No period at all"), "No period at all");
  assert.equal(firstSentence("Ends in the U.S."), "Ends in the U.S.");
});

if (failures > 0) {
  console.error(`\n${failures} scoreboard test(s) failed`);
  process.exit(1);
}
console.log("\nAll scoreboard tests passed");
