// scripts/test-city-pages.ts
// Lane 9 (plans/lane-9-city-pages.md): which cities get a page, how a city's
// operators are ordered, and what the page says. Pure; no database.
// Run with: npx tsx scripts/test-city-pages.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { CITY_PAGE_COUNT, buildCityPages, cityName, citySlug, citySummary, rankCities, sourceLine, splitTopCities, unsourcedLine, type CityRow } from "@/lib/city-pages";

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

const co = (slug: string, name: string) => ({ slug, display_name: name });
const row = (over: Partial<CityRow> & Pick<CityRow, "name" | "company">): CityRow => ({
  metro_area: null, country: "US", status: "public", launch_date: null, public_access_date: null, service_area_sq_mi: null,
  status_as_of: null, program: null, status_source: null, ...over,
});
const WAYMO = co("waymo", "Waymo");
const TESLA = co("tesla", "Tesla");
const ZOOX = co("zoox", "Zoox");
const BAIDU = co("baidu-apollo", "Baidu Apollo");
const prog = (slug: string, name: string) => ({ slug, display_name: name });

const ROWS: CityRow[] = [
  row({ name: "Austin", company: WAYMO, status: "public", launch_date: "2025-03-04" }),
  row({ name: "Austin", company: TESLA, program: prog("tesla-robotaxi", "Tesla Robotaxi"), status: "public", launch_date: "2025-06-22" }),
  row({ name: "Austin", company: ZOOX, program: prog("zoox", "Zoox"), status: "employee" }),
  row({ name: "San Francisco", metro_area: "Bay Area", company: WAYMO, status: "public", launch_date: "2022-11-01", service_area_sq_mi: 260 }),
  row({ name: "San Jose", metro_area: "Bay Area", company: WAYMO, status: "waitlist", launch_date: "2025-11-01" }),
  row({ name: "Bay Area", company: TESLA, program: prog("tesla-robotaxi", "Tesla Robotaxi"), status: "waitlist" }),
  row({ name: "Las Vegas", company: ZOOX, program: prog("zoox", "Zoox"), status: "public", launch_date: "2025-09-10", status_as_of: "2025-09-10", status_source: { url: "https://zoox.com/x", publisher: "Zoox", title: "Launch" } }),
  row({ name: "Phoenix", company: WAYMO, status: "public", launch_date: "2020-10-08" }),
  row({ name: "Wuhan", country: "CN", company: BAIDU, program: prog("apollo-go", "Apollo Go"), status: "public" }),
  row({ name: "Denver", company: WAYMO, status: "announced" }),
  row({ name: "Nashville", company: WAYMO, status: "waitlist" }),
  row({ name: "Georgetown", country: "US", company: WAYMO, status: "announced" }),
  row({ name: "Georgetown", country: "GY", company: BAIDU, status: "announced" }),
];

test("a city is its metro area where one is recorded, and operators in one metro share a page", () => {
  assert.equal(cityName({ name: "San Francisco", metro_area: "Bay Area" }), "Bay Area");
  assert.equal(cityName({ name: "Austin", metro_area: null }), "Austin");
  assert.equal(cityName({ name: "Austin", metro_area: "  " }), "Austin");
  const bay = buildCityPages(ROWS).find((c) => c.name === "Bay Area")!;
  assert.deepEqual(bay.operators.map((o) => o.name), ["Waymo", "Tesla Robotaxi"]);
  // Waymo has two rows in the metro; its most advanced status speaks for it.
  assert.equal(bay.operators[0].status, "public");
  assert.equal(bay.operators[0].recordedAs, "San Francisco");
  assert.equal(bay.operators[1].recordedAs, null);
  assert.equal(bay.carrying, 2);
});

test("the same name in two countries is two cities, with two slugs", () => {
  const pages = buildCityPages(ROWS).filter((c) => c.name === "Georgetown");
  assert.equal(pages.length, 2);
  assert.deepEqual(pages.map((p) => p.slug).sort(), ["georgetown", "georgetown-gy"]);
  assert.equal(citySlug("Las Vegas", "US"), "las-vegas");
  assert.equal(citySlug("São Paulo", "BR"), "sao-paulo-br");
  assert.equal(citySlug("Wuhan", "cn"), "wuhan-cn");
});

test("within a city, operators are ordered by status, then by launch date", () => {
  const austin = buildCityPages(ROWS).find((c) => c.name === "Austin")!;
  assert.deepEqual(austin.operators.map((o) => `${o.name}:${o.status}`), ["Waymo:public", "Tesla Robotaxi:public", "Zoox:employee"]);
  assert.equal(austin.carrying, 2);
  assert.deepEqual(austin.operators.map((o) => o.href), ["/operators/waymo-one", "/operators/tesla-robotaxi", "/operators/zoox"]);
});

test("cities are ranked by operators carrying riders, then operators present, then name; five get pages", () => {
  const ranked = rankCities(buildCityPages(ROWS)).map((c) => `${c.name}:${c.carrying}:${c.operators.length}`);
  assert.deepEqual(ranked.slice(0, 6), ["Austin:2:3", "Bay Area:2:2", "Las Vegas:1:1", "Nashville:1:1", "Phoenix:1:1", "Wuhan:1:1"]);
  const { top, rest } = splitTopCities(buildCityPages(ROWS));
  assert.equal(top.length, CITY_PAGE_COUNT);
  assert.equal(CITY_PAGE_COUNT, 5);
  assert.equal(top.length + rest.length, buildCityPages(ROWS).length);
  assert.ok(!top.some((c) => c.name === "Denver"), "an announced-only city does not outrank a live one");
  // The order does not depend on how the rows came back.
  assert.deepEqual(rankCities(buildCityPages([...ROWS].reverse())).map((c) => c.slug), rankCities(buildCityPages(ROWS)).map((c) => c.slug));
  // Fewer cities than five: all of them, no padding.
  assert.equal(splitTopCities(buildCityPages(ROWS.slice(0, 3))).top.length, 1);
  assert.deepEqual(splitTopCities([]), { top: [], rest: [] });
});

test("the summary sentence is derived from the rows", () => {
  const pages = buildCityPages(ROWS);
  const by = (n: string) => pages.find((c) => c.name === n)!;
  assert.equal(citySummary(by("Austin")), "Two operators carry public riders in Austin. One more is at an earlier stage.");
  assert.equal(citySummary(by("Phoenix")), "One operator carries public riders in Phoenix.");
  assert.equal(citySummary(by("Denver")), "No operator on record carries public riders in Denver yet. One operator is at an earlier stage.");
  assert.equal(citySummary({ slug: "x", name: "Nowhere", country: "US", operators: [], carrying: 0 }), "No operator is on record in Nowhere.");
});

test("a status with no source says so; a sourced one names its publisher and date", () => {
  const pages = buildCityPages(ROWS);
  const vegas = pages.find((c) => c.name === "Las Vegas")!.operators[0];
  assert.equal(sourceLine(vegas), "Zoox, as of 2025-09-10");
  assert.equal(vegas.source?.url, "https://zoox.com/x");
  assert.equal(sourceLine(pages.find((c) => c.name === "Phoenix")!.operators[0]), "source not on file");
  assert.equal(sourceLine({ source: { url: "u", publisher: "Waymo", asOf: null } }), "Waymo, undated");
});

test("the note about unsourced statuses says what it means", () => {
  assert.equal(unsourcedLine(2, 3), "2 of 3 statuses on this page have no source on file yet.");
  assert.equal(unsourcedLine(1, 3), "1 of 3 statuses on this page has no source on file yet.");
  assert.equal(unsourcedLine(3, 3), "No status on this page has a source on file yet.");
  assert.equal(unsourcedLine(1, 1), "The status on this page has no source on file yet.");
  assert.equal(unsourcedLine(0, 3), "");
});

test("a failed read is an error, a slug outside the top five is a 404, and the views invent nothing", () => {
  const lib = readFileSync("lib/city-pages.ts", "utf8");
  assert.ok(lib.includes("if (error) throw new Error(`city pages: cities read failed"));
  const page = readFileSync("app/(public)/cities/[slug]/page.tsx", "utf8");
  assert.ok(page.includes("splitTopCities(await getCityPages()).top.find((c) => c.slug === slug)"));
  assert.ok(page.includes("if (!page) notFound();"));
  const views = readFileSync("components/cities/CityViews.tsx", "utf8");
  assert.ok(views.includes('"not on record"'));
  assert.ok(!views.includes("\u2014"));
  assert.ok(readFileSync("components/sections/PageShell.tsx", "utf8").includes('{ label: "Cities", href: "/cities" }'));
  assert.ok(readFileSync("lib/revalidate-figures.ts", "utf8").includes('revalidatePath("/cities/[slug]", "page")'));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall city page tests passed");
