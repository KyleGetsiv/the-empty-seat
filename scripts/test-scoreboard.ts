import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildScoreboard,
  MEASURES,
  type ScoreboardCell,
  type ScoreboardOperator,
  type SourceTier,
} from "@/lib/scoreboard";
import { scoreboardFixture } from "@/lib/scoreboard-fixture";

function cell(
  value: number | null,
  tier: SourceTier = "company_disclosed",
): ScoreboardCell {
  return { value, tier, asOf: "2026-01-01", sourceUrl: null };
}

function operator(
  name: string,
  cells: Partial<ScoreboardOperator["cells"]> = {},
): ScoreboardOperator {
  return {
    slug: name.toLowerCase(),
    name,
    cells: {
      fleet_size: cell(null),
      cities_live: cell(null),
      driverless_miles: cell(null),
      paid_rides: cell(null),
      ...cells,
    },
  };
}

test("a clear leader in each row, ordered by wins then paid rides", () => {
  assert.deepEqual(MEASURES, ["fleet_size", "cities_live", "driverless_miles", "paid_rides"]);
  const columns = buildScoreboard([
    operator("A", { cities_live: cell(20), paid_rides: cell(100) }),
    operator("B", { fleet_size: cell(10), paid_rides: cell(300) }),
    operator("C", {
      fleet_size: cell(20),
      cities_live: cell(10),
      driverless_miles: cell(500),
      paid_rides: cell(200),
    }),
  ]);
  const summary = columns.map((c) => [
    c.name, c.leadingMeasures, c.rowsLed, c.isOverallLeader,
  ]);
  assert.deepEqual(summary, [
    ["C", ["fleet_size", "driverless_miles"], 2, true],
    ["B", ["paid_rides"], 1, false],
    ["A", ["cities_live"], 1, false],
  ]);
});

test("zero can win and ranks ahead of missing data", () => {
  const [first, last] = buildScoreboard([
    operator("A"),
    operator("B", { fleet_size: cell(0) }),
  ]);
  assert.equal(first.name, "B");
  assert.deepEqual(first.leadingMeasures, ["fleet_size"]);
  assert.equal(last.name, "A");
  assert.equal(last.rowsLed, 0);
  assert.equal(last.disclosedCount, 0);
});

test("a higher community estimate stays visible but a press report can win", () => {
  const estimate = cell(500, "community_tracked");
  const [first, last] = buildScoreboard([
    operator("A", { fleet_size: estimate, cities_live: cell(10, "community_tracked") }),
    operator("B", { fleet_size: cell(100, "press_reported"), cities_live: cell(10) }),
  ]);
  assert.deepEqual(first.leadingMeasures, ["fleet_size", "cities_live"]);
  assert.deepEqual(last.cells.fleet_size, estimate);
  assert.equal(last.rowsLed, 0);
});

test("a two-way tie credits both leaders exactly once", () => {
  const columns = buildScoreboard([
    operator("B", { cities_live: cell(10) }),
    operator("C", { cities_live: cell(5) }),
    operator("A", { cities_live: cell(10, "regulatory") }),
  ]);
  assert.deepEqual(columns.map((c) => c.leadingMeasures), [["cities_live"], ["cities_live"], []]);
  assert.deepEqual(columns.map((c) => c.rowsLed), [1, 1, 0]);
  assert.deepEqual(columns.map((c) => c.isOverallLeader), [true, false, false]);
});

test("a row with only null and community figures has no leader", () => {
  const columns = buildScoreboard([
    operator("A", { driverless_miles: cell(100, "community_tracked") }),
    operator("B", { cities_live: cell(5) }),
  ]);
  assert.deepEqual(columns.map((c) => c.leadingMeasures), [["cities_live"], []]);
});

test("equal wins sort by eligible paid rides, missing last, then name", () => {
  const columns = buildScoreboard([
    operator("B", { paid_rides: cell(500, "community_tracked") }),
    operator("E", { paid_rides: cell(100) }),
    operator("D", { paid_rides: cell(100, "press_reported") }),
    operator("C", { paid_rides: cell(0) }),
    operator("A"),
    operator("F", { paid_rides: cell(200) }),
  ]);
  assert.deepEqual(columns.map((c) => c.name), ["F", "D", "E", "C", "A", "B"]);
});

test("no eligible figures means alphabetical order and no overall leader", () => {
  const columns = buildScoreboard([
    operator("B", { paid_rides: cell(100, "community_tracked") }),
    operator("A"),
  ]);
  assert.deepEqual(columns.map((c) => c.name), ["A", "B"]);
  assert.ok(columns.every((c) => !c.isOverallLeader && c.rowsLed === 0));
  assert.deepEqual(buildScoreboard([]), []);
});

test("only non-null company and regulatory figures count as disclosed", () => {
  const columns = buildScoreboard([
    operator("A", {
      fleet_size: cell(0),
      cities_live: cell(5, "regulatory"),
      driverless_miles: cell(100, "press_reported"),
      paid_rides: cell(50, "community_tracked"),
    }),
    operator("B", { fleet_size: cell(null, "regulatory") }),
  ]);
  assert.deepEqual(columns.map((c) => c.disclosedCount), [2, 0]);
});

test("building columns leaves the input order and nested cells unchanged", () => {
  const input = structuredClone(scoreboardFixture);
  const before = structuredClone(input);
  const columns = buildScoreboard(input);
  assert.notDeepEqual(columns.map((c) => c.name), before.map((c) => c.name));
  assert.deepEqual(input, before);
});

test("the fixture contains only the six invented operators", () => {
  assert.deepEqual(
    scoreboardFixture.map((c) => c.name).sort(),
    ["Operator A", "Operator B", "Operator C", "Operator D", "Operator E", "Operator F"],
  );
  assert.doesNotMatch(
    JSON.stringify(scoreboardFixture),
    /Waymo|Tesla|Zoox|Baidu|Apollo|Pony|WeRide|Nuro|Motional|Avride|May Mobility/i,
  );
});
