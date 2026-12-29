// Figures in the page as text: the tables under the browser-drawn charts,
// the city lists under the maps, and the guard that a new chart or map
// cannot ship without one. No database.
// Run: npx tsx scripts/test-chart-tables.ts
// Plan: plans/lane-39-machine-readable.md (part 39b).

import { strict as assert } from "assert";
import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DisclosedRidesTable } from "@/components/charts/DisclosedRidesTable";
import type { DisclosedChartPoint } from "@/components/charts/DisclosedRidesChart";
import { CpucComparisonTable } from "@/components/landscape/CpucComparisonTable";
import { QuarterlyTripsTable } from "@/components/operations/QuarterlyTripsTable";
import type { ChartDataPoint } from "@/components/operations/QuarterlyTripsChart";
import { MapCityList } from "@/components/ui/MapCityList";
import { BROWSER_DRAWN, DRAWN_INNER } from "@/lib/chart-tables";
import { visibleText, warnings } from "@/lib/checks/live-site";
import type { CpucComparisonSeries } from "@/lib/landscape-types";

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

const t = (iso: string) => new Date(`${iso}T00:00:00Z`).getTime();
const point = (over: Partial<DisclosedChartPoint>): DisclosedChartPoint => ({
  t: t("2026-03-01"),
  dateLabel: "Mar 2026",
  company: 500000,
  thirdParty: null,
  statedBy: null,
  attribution: "company",
  sourceUrl: "https://waymo.test/blog",
  sourcePublisher: "Waymo",
  ...over,
});

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else if (/\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

test("5. the rides table holds every point the chart plots: value, full date, who stated it, source link", () => {
  const points = [
    point({}),
    point({ t: t("2026-08-14"), company: null, thirdParty: 650000, attribution: "investor", statedBy: "Tiger Global", sourceUrl: "https://press.test/letter", sourcePublisher: "CNBC" }),
    point({ t: t("2026-12-22"), company: 925000, sourceUrl: null, sourcePublisher: null }),
  ];
  const html = renderToStaticMarkup(createElement(DisclosedRidesTable, { points }));
  const text = visibleText(html);
  for (const expected of ["Mar 1, 2026", "500,000", "Aug 14, 2026", "650,000", "Tiger Global (third party, not confirmed by Waymo)", "Dec 22, 2026", "925,000", "source not on file"]) assert.ok(text.includes(expected), expected);
  assert.ok(html.includes('href="https://waymo.test/blog"') && html.includes('href="https://press.test/letter"'));
  assert.equal((html.match(/<tr /g) ?? []).length, points.length + 1);
  assert.ok(html.startsWith("<details"), "the table sits under a details element, so it opens without JavaScript");
  assert.equal(renderToStaticMarkup(createElement(DisclosedRidesTable, { points: [] })), "");
  assert.deepEqual(warnings("/waymo", `<main>${html}</main>`), []);
});

test("5. the quarterly table holds every quarter the chart plots", () => {
  const data: ChartDataPoint[] = [
    { label: "Q1 2026", trips: 4000000, qoqGrowth: null },
    { label: "Q2 2026", trips: 4600000.4, qoqGrowth: 15 },
    { label: "Q3 2026", trips: 4370000, qoqGrowth: -5 },
  ];
  const text = visibleText(renderToStaticMarkup(createElement(QuarterlyTripsTable, { data })));
  for (const expected of ["Q1 2026", "4,000,000", "first quarter on file", "Q2 2026", "4,600,000", "+15.0%", "Q3 2026", "4,370,000", "-5.0%"]) assert.ok(text.includes(expected), expected);
  assert.equal(renderToStaticMarkup(createElement(QuarterlyTripsTable, { data: [] })), "");
});

test("5. the comparison table holds every program's quarters, linked where a filing is on file", () => {
  const series: CpucComparisonSeries[] = [
    { key: "waymo", label: "Waymo", tier: "deployment", points: [{ quarter: "Q1 2026", period_start: "2026-01-01", trips: 4000000, vmt: null }, { quarter: "Q2 2026", period_start: "2026-04-01", trips: 4600000, vmt: null }] },
    { key: "zoox", label: "Zoox", tier: "pilot", points: [{ quarter: "Q2 2026", period_start: "2026-04-01", trips: 1234, vmt: 5000, source_url: "https://cpuc.test/zoox-q2" }] },
  ];
  const html = renderToStaticMarkup(createElement(CpucComparisonTable, { series }));
  const text = visibleText(html);
  for (const expected of ["Waymo (deployment tier)", "Zoox (pilot tier)", "Q1 2026", "4,000,000", "Q2 2026", "4,600,000", "1,234", "no filing"]) assert.ok(text.includes(expected), expected);
  assert.ok(html.includes('href="https://cpuc.test/zoox-q2"'));
  // Q1 comes before Q2, and Zoox's missing Q1 is said, not left blank.
  assert.ok(text.indexOf("Q1 2026") < text.indexOf("Q2 2026"));
  assert.equal((text.match(/no filing(?! link)/g) ?? []).length, 1);
  assert.equal(renderToStaticMarkup(createElement(CpucComparisonTable, { series: [] })), "");
  assert.deepEqual(warnings("/landscape", `<main>${html}</main>`), []);
});

test("5b. every component that draws in the browser is registered beside the text that carries it", () => {
  const drawers = [...walk("components"), ...walk("app")]
    .filter((f) => f.endsWith(".tsx"))
    .filter((f) => /from "(recharts|mapbox-gl|react-map-gl)[^"]*"/.test(readFileSync(f, "utf8")));
  assert.ok(drawers.length >= 5, `only ${drawers.length} drawing components found; the file walk is broken`);
  const registered = new Set([...BROWSER_DRAWN.map((b) => b.component), ...DRAWN_INNER]);
  // A map's client wrapper imports the inner map, not the library, so it is checked by name below.
  for (const f of drawers) assert.ok(registered.has(f), `${f} draws in the browser and is not in lib/chart-tables.ts. Give it a table or list and register it.`);
  for (const b of BROWSER_DRAWN) {
    assert.ok(existsSync(b.component), b.component);
    assert.ok(existsSync(b.text), b.text);
    assert.ok(!/^"use client"/.test(readFileSync(b.text, "utf8")), `${b.text} must render on the server`);
    assert.ok(b.usedIn.length > 0);
  }
  for (const inner of DRAWN_INNER) assert.ok(existsSync(inner), inner);
});

test("5b. every file that renders a chart or map also renders its text, and nothing renders one unlisted", () => {
  const name = (file: string) => file.split("/").pop()!.replace(/\.tsx$/, "");
  const sources = [...walk("components"), ...walk("app")].filter((f) => f.endsWith(".tsx"));
  for (const b of BROWSER_DRAWN) {
    const tag = new RegExp(`<${name(b.component)}\\b`);
    const users = sources.filter((f) => f !== b.component && tag.test(readFileSync(f, "utf8")));
    assert.deepEqual(users.sort(), b.usedIn.map((u) => u.file).sort(), `${b.component} is rendered by files the registry does not list (or lists files that do not render it)`);
    for (const u of b.usedIn) {
      const src = readFileSync(u.file, "utf8");
      const charts = (src.match(new RegExp(`<${name(b.component)}\\b`, "g")) ?? []).length;
      if (u.ownText) {
        assert.ok(src.includes("<table"), `${u.file} claims its own table and has none`);
        continue;
      }
      const texts = (src.match(new RegExp(`<${name(b.text)}\\b`, "g")) ?? []).length;
      assert.ok(texts >= charts, `${u.file} renders ${name(b.component)} ${charts} time(s) and ${name(b.text)} ${texts} time(s)`);
    }
  }
});

test("5c. the list under a map names every city the map is given, grouped by operator", () => {
  const cities = [
    { name: "Phoenix", group: "Waymo One", status: "public" },
    { name: "Austin", group: "Tesla Robotaxi", status: "public" },
    { name: "Miami", group: "Waymo One", status: "waitlist" },
    { name: "Wuhan", group: "Baidu Apollo Go", status: "employee" },
    { name: "Nashville", group: "Waymo One", status: "announced" },
  ];
  const html = renderToStaticMarkup(createElement(MapCityList, { cities }));
  const text = visibleText(html);
  for (const c of cities) assert.ok(text.includes(c.name), c.name);
  assert.ok(text.includes("Waymo One: Phoenix (open to the public), Miami (waitlist), Nashville (announced)"), text);
  assert.ok(text.includes("Baidu Apollo Go: Wuhan (employees only)"));
  assert.ok(html.startsWith("<details"));
  assert.equal(renderToStaticMarkup(createElement(MapCityList, { cities: [] })), "");
  // Ungrouped, as on the Waymo map.
  assert.ok(visibleText(renderToStaticMarkup(createElement(MapCityList, { cities: [{ name: "Phoenix" }, { name: "Atlanta" }] }))).includes("Phoenix, Atlanta"));
  // Each map call passes the same array to its list.
  const ops = readFileSync("components/sections/Operations.tsx", "utf8");
  assert.ok(ops.includes("<CoverageMapClient name={name} cities={mapCities} />") && ops.includes("<MapCityList cities={mapCities.map("));
  const land = readFileSync("app/(public)/landscape/page.tsx", "utf8");
  // One map on the landscape page since lane 47, with a switch between two views; its list names every city in both.
  assert.equal(land.split("<OperatorMapClient").length, 2);
  assert.ok(land.includes("<OperatorMapClient cities={allCities}") && land.includes("<MapCityList cities={allCities.map("));
});

test("the rule is written down where agents read it", () => {
  const agents = readFileSync("AGENTS.md", "utf8");
  assert.ok(agents.includes("**Figures are in the page as text.**") && agents.includes("lib/chart-tables.ts"));
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall chart table tests passed");
