// "Testing in N more" under a cities figure. Plan: plans/lane-8-testing-cities.md.
// Needs no database. Run: npx tsx scripts/test-testing-cities.ts

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CellBody } from "@/components/scoreboard/Scoreboard";
import { TestingCityList, TestingLine } from "@/components/scoreboard/TestingLine";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { buildScoreboard, type ScoreboardCell } from "@/lib/scoreboard";
import { testingCities, testingNote, type CityForTesting } from "@/lib/testing-cities";

let failures = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${name}\n      ${(err as Error).message}`);
  }
}

const TODAY = "2026-12-24";
const programs = [
  { id: "p-zoox", slug: "zoox", lead_company_id: "c-amazon" },
  { id: "p-waymo", slug: "waymo-one", lead_company_id: "c-alphabet" },
];
const city = (over: Partial<CityForTesting>): CityForTesting => ({
  name: "Austin",
  program_id: "p-zoox",
  company_id: "c-amazon",
  status: "employee",
  status_as_of: "2026-10-13",
  status_source_tier: "press_reported",
  status_source_url: "https://example.com/zoox",
  ...over,
});
const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(createElement(TooltipProvider, null, el));

test("counts only employee cities with a source, a date and a known tier", () => {
  const r = testingCities(
    [
      city({}),
      city({ name: "Miami" }),
      city({ name: "Public", status: "public" }),
      city({ name: "Waitlist", status: "waitlist" }),
      city({ name: "NoSource", status_source_url: null }),
      city({ name: "BadLink", status_source_url: "see filing" }),
      city({ name: "NoDate", status_as_of: null }),
      city({ name: "NoTier", status_source_tier: null }),
      city({ name: "OddTier", status_source_tier: "rumor" }),
    ],
    programs,
    TODAY,
  );
  assert.deepEqual(r.bySlug.zoox.cities.map((c) => c.name), ["Austin", "Miami"]);
  assert.deepEqual(r.uncounted, ["zoox: NoSource (no source)", "zoox: BadLink (no source)", "zoox: NoDate (no date)", "zoox: NoTier (no tier)", "zoox: OddTier (no tier)"]);
  assert.equal(r.bySlug["waymo-one"], undefined);
});

test("a test city older than the freshness window, or dated in the future, is not counted and is listed", () => {
  const r = testingCities([city({ name: "Edge", status_as_of: "2026-09-15" }), city({ name: "Old", status_as_of: "2026-09-14" }), city({ name: "Ahead", status_as_of: "2027-01-01" })], programs, TODAY);
  assert.deepEqual(r.bySlug.zoox.cities.map((c) => c.name), ["Edge"]);
  assert.deepEqual(r.uncounted, ["zoox: Old (status is stale)", "zoox: Ahead (dated in the future)"]);
});

test("a city belongs to the program it names; one with no program belongs to its company's program", () => {
  const r = testingCities(
    [
      city({ name: "Named", program_id: "p-waymo", company_id: "c-amazon" }),
      city({ name: "ByCompany", program_id: null, company_id: "c-alphabet" }),
      city({ name: "OtherProgram", program_id: "p-other", company_id: "c-alphabet" }),
    ],
    programs,
    TODAY,
  );
  assert.deepEqual(r.bySlug["waymo-one"].cities.map((c) => c.name), ["ByCompany", "Named"]);
  assert.equal(r.bySlug.zoox, undefined);
});

test("the line's tier is the weakest among its cities", () => {
  const r = testingCities([city({ status_source_tier: "company_disclosed" }), city({ name: "Miami" })], programs, TODAY);
  assert.equal(r.bySlug.zoox.tier, "press_reported");
  assert.equal(testingCities([city({ status_source_tier: "company_disclosed" }), city({ name: "B", status_source_tier: "regulatory" })], programs, TODAY).bySlug.zoox.tier, "regulatory");
});

test("wording: more only above a live count; zero says nothing", () => {
  assert.equal(testingNote(2, true), "Testing in 2 more");
  assert.equal(testingNote(2, false), "Testing in 2");
  assert.equal(testingNote(0, true), null);
  assert.equal(testingNote(1.5, true), null);
});

const line = testingCities([city({}), city({ name: "Miami" })], programs, TODAY).bySlug.zoox;
const figure: ScoreboardCell = { value: 2, asOf: "2026-12-01", tier: "company_disclosed", sourceUrl: "https://example.com/f" };
const empty: ScoreboardCell = { value: null, asOf: null, tier: null, sourceUrl: null };
const cellWith = (cell: ScoreboardCell, withheld = false) =>
  html(
    createElement(CellBody, {
      cell,
      isLeader: false,
      stale: false,
      note: null,
      withheld,
      dateLabel: { prefix: "as of" },
      below: createElement(TestingLine, { line, hasLiveCount: cell.value !== null }),
    }),
  );

test("rendered: the line shows under a figure, labeled with its tier", () => {
  const out = cellWith(figure);
  assert.match(out, /Testing in 2 more/);
  assert.match(out, /\(press\)/);
  assert.ok(out.indexOf("Testing in 2 more") > out.indexOf(">2<"), "the line comes after the figure");
});

test("rendered: the line also shows under Not disclosed and under a withheld figure, without 'more'", () => {
  const out = cellWith(empty);
  assert.match(out, /Not disclosed/);
  assert.match(out, /Testing in 2</);
  assert.doesNotMatch(out, /more/);
  const held = cellWith(empty, true);
  assert.match(held, /Withheld/);
  assert.match(held, /Testing in 2</);
});

test("rendered: a cell with no line is unchanged", () => {
  const plain = html(createElement(CellBody, { cell: empty, isLeader: false, stale: false, note: null, withheld: false, dateLabel: { prefix: "as of" } }));
  assert.doesNotMatch(plain, /Testing/);
});

test("rendered: the tooltip lists every counted city with its date and source link", () => {
  const out = renderToStaticMarkup(createElement(TestingCityList, { line }));
  for (const name of ["Austin", "Miami"]) assert.match(out, new RegExp(`${name}: as of 2026-10-13, press`));
  assert.equal(out.split('href="https://example.com/zoox"').length - 1, 2);
});

test("a test-city count never changes the cities figure or which operator leads the row", () => {
  const ops = [
    { slug: "zoox", name: "Zoox", cells: { cities_live: { ...figure, value: 2 } } },
    { slug: "waymo-one", name: "Waymo", cells: { cities_live: { ...figure, value: 3 } } },
  ];
  const before = JSON.stringify(buildScoreboard(ops));
  testingCities([city({}), city({ name: "Miami" }), city({ name: "Third" })], programs, TODAY);
  assert.equal(JSON.stringify(buildScoreboard(ops)), before);
  // buildScoreboard takes no test-city input at all.
  assert.doesNotMatch(readFileSync("lib/scoreboard.ts", "utf8"), /testing/i);
});

test("the homepage passes the line to the cities row only, and the read fails loudly", () => {
  const who = readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8");
  assert.match(who, /cellBelow\[slug\] = \{ cities_live:/);
  const data = readFileSync("lib/scoreboard-data.ts", "utf8");
  assert.match(data, /cities read failed/);
  assert.match(data, /test cities on file but not counted/);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall testing-cities tests passed");
