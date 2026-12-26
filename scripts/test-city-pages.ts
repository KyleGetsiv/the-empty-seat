// scripts/test-city-pages.ts
// Lane 9 (plans/lane-9-city-pages.md): which cities get a page, how a city's
// operators are ordered, and what the page says. Pure; no database.
// Run with: npx tsx scripts/test-city-pages.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { CITY_PAGE_COUNT, buildCityPages, cityName, citySlug, citySummary, rankCities, sourceLine, splitTopCities, unsourcedLine, unsourcedNote, type CityRow } from "@/lib/city-pages";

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
const SRC = { url: "https://example.com/s", publisher: "Example", title: "t" };
// Sourced, dated and tiered by default; `unsourced` rows override all three to null.
const row = (over: Partial<CityRow> & Pick<CityRow, "name" | "company">): CityRow => ({
  metro_area: null, country: "US", status: "public", launch_date: null, public_access_date: null, service_area_sq_mi: null,
  status_as_of: "2026-12-01", status_source_tier: "company_disclosed", program: null, status_source: SRC, ...over,
});
const NO_SOURCE = { status_as_of: null, status_source: null, status_source_tier: null };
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
  assert.equal(citySummary(by("Denver")), "No company or regulator source shows an operator carrying public riders in Denver yet. One operator is at an earlier stage.");
  assert.equal(citySummary({ slug: "x", name: "Nowhere", country: "US", operators: [], carrying: 0, humanDriven: 0, reported: 0, unsourced: 0 }), "No operator is on record in Nowhere.");
});

test("only sourced, dated statuses are counted; the rest are listed and said separately", () => {
  const rows = [
    row({ name: "Austin", company: WAYMO, status: "public" }),
    row({ name: "Austin", company: TESLA, program: prog("tesla-robotaxi", "Tesla Robotaxi"), status: "public", ...NO_SOURCE }),
    row({ name: "Austin", company: ZOOX, program: prog("zoox", "Zoox"), status: "employee", ...NO_SOURCE }),
  ];
  const austin = buildCityPages(rows)[0];
  assert.equal(austin.operators.length, 3, "all three are listed");
  assert.equal(austin.carrying, 1, "only the sourced one is counted");
  assert.equal(austin.unsourced, 2);
  assert.equal(citySummary(austin), "One operator carries public riders in Austin. The site's own record lists a further two operators here without a source.");
  // A source with no date does not count either.
  const undated = buildCityPages([row({ name: "Austin", company: WAYMO, status: "public", status_as_of: null })])[0];
  assert.equal(undated.carrying, 0);
  assert.equal(undated.unsourced, 1);
  assert.equal(undated.operators[0].source, null);
});

test("a city with nothing sourced gives no count, and does not read as no service", () => {
  const page = buildCityPages([
    row({ name: "Phoenix", company: WAYMO, status: "public", ...NO_SOURCE }),
    row({ name: "Phoenix", company: TESLA, status: "waitlist", ...NO_SOURCE }),
  ])[0];
  assert.equal(page.carrying, 0);
  assert.equal(citySummary(page), "No status in Phoenix has a source on file yet, so no count is given. The site's own record lists two operators here without a source.");
});

test("an unsourced city never outranks a sourced one", () => {
  const pages = buildCityPages([
    row({ name: "Aaa", company: WAYMO, status: "public", ...NO_SOURCE }),
    row({ name: "Aaa", company: TESLA, status: "public", ...NO_SOURCE }),
    row({ name: "Zzz", company: WAYMO, status: "public" }),
  ]);
  assert.deepEqual(rankCities(pages).map((c) => c.name), ["Zzz", "Aaa"]);
});

test("a status with no source says so; a sourced one names its publisher and date", () => {
  const pages = buildCityPages([...ROWS, row({ name: "Tucson", company: WAYMO, ...NO_SOURCE })]);
  const vegas = pages.find((c) => c.name === "Las Vegas")!.operators[0];
  assert.equal(sourceLine(vegas), "Zoox, as of 2025-09-10 (company disclosed)");
  assert.equal(vegas.source?.url, "https://zoox.com/x");
  assert.equal(sourceLine(pages.find((c) => c.name === "Tucson")!.operators[0]), "source not on file");
});

// --- tiers (migration 0020) and the row that speaks for an operator ---------

test("a status with a source and a date but no tier, or an unknown tier, is not counted", () => {
  for (const tier of [null, "", "rumour"]) {
    const page = buildCityPages([row({ name: "Phoenix", company: WAYMO, status_source_tier: tier })])[0];
    assert.equal(page.carrying, 0, String(tier));
    assert.equal(page.unsourced, 1, String(tier));
    assert.equal(page.operators[0].source, null);
  }
});

test("only a company's or a regulator's evidence is counted and ranked; press and community are labeled and said separately", () => {
  const pages = buildCityPages([
    row({ name: "Aaa", company: WAYMO, status_source_tier: "press_reported" }),
    row({ name: "Aaa", company: TESLA, status_source_tier: "community_tracked" }),
    row({ name: "Aaa", company: ZOOX, status: "employee", status_source_tier: "press_reported" }),
    row({ name: "Zzz", company: WAYMO, status_source_tier: "regulatory" }),
  ]);
  const aaa = pages.find((c) => c.name === "Aaa")!;
  assert.deepEqual([aaa.carrying, aaa.reported, aaa.unsourced], [0, 3, 0]);
  assert.deepEqual(rankCities(pages).map((c) => c.name), ["Zzz", "Aaa"], "two press reports never outrank one regulator record");
  assert.equal(
    citySummary(aaa),
    "No company or regulator source shows an operator carrying public riders in Aaa yet. Three operators are on record from a press report or a community tracker, not confirmed by the company or a regulator.",
  );
  // An earlier stage known only from a tracker is never counted with the
  // confirmed ones (Codex review, pull request 48).
  const mixed = buildCityPages([
    row({ name: "Mmm", company: WAYMO }),
    row({ name: "Mmm", company: ZOOX, status: "employee" }),
    row({ name: "Mmm", company: TESLA, status: "employee", status_source_tier: "community_tracked" }),
  ])[0];
  assert.equal(
    citySummary(mixed),
    "One operator carries public riders in Mmm. One more is at an earlier stage. One operator is on record from a press report or a community tracker, not confirmed by the company or a regulator.",
  );
  assert.equal(sourceLine(aaa.operators.find((o) => o.name === "Waymo")!), "Example, as of 2026-12-01 (press report)");
  assert.equal(sourceLine(aaa.operators.find((o) => o.name === "Tesla")!), "Example, as of 2026-12-01 (community tracked)");
  assert.equal(sourceLine(pages.find((c) => c.name === "Zzz")!.operators[0]), "Example, as of 2026-12-01 (regulator filing)");
});

test("in one metro, a sourced row speaks for the operator over an unsourced one, in either order", () => {
  const sourced = row({ name: "Tempe", metro_area: "Phoenix", company: WAYMO, status: "waitlist" });
  const unsourced = row({ name: "Scottsdale", metro_area: "Phoenix", company: WAYMO, status: "public", ...NO_SOURCE });
  for (const rows of [[sourced, unsourced], [unsourced, sourced]]) {
    const page = buildCityPages(rows)[0];
    assert.equal(page.operators.length, 1);
    assert.equal(page.operators[0].status, "waitlist");
    assert.equal(page.carrying, 1, "the sourced waitlist status establishes public riders");
    assert.equal(page.unsourced, 0);
  }
  // Confirmed evidence over a press report, whatever the statuses.
  const press = row({ name: "Mesa", metro_area: "Phoenix", company: WAYMO, status: "public", status_source_tier: "press_reported" });
  for (const rows of [[sourced, press], [press, sourced]]) assert.equal(buildCityPages(rows)[0].operators[0].recordedAs, "Tempe");
  // Equal evidence and status: newest date, then place name, never row order.
  const a = row({ name: "Chandler", metro_area: "Phoenix", company: WAYMO, status_as_of: "2026-11-01" });
  const b = row({ name: "Gilbert", metro_area: "Phoenix", company: WAYMO, status_as_of: "2026-12-01" });
  const c = row({ name: "Avondale", metro_area: "Phoenix", company: WAYMO, status_as_of: "2026-12-01" });
  for (const rows of [[a, b, c], [c, b, a], [b, a, c]]) assert.equal(buildCityPages(rows)[0].operators[0].recordedAs, "Avondale");
});

test("a row made in the admin without a program is the same operator as its company's seeded row", () => {
  const TESLA_PROG = prog("tesla-robotaxi", "Tesla Robotaxi");
  const seeded = row({ name: "Austin", metro_area: "Austin Metro", company: TESLA, program: TESLA_PROG, ...NO_SOURCE });
  const admin = row({ name: "Round Rock", metro_area: "Austin Metro", company: TESLA, program: null });
  for (const rows of [[seeded, admin], [admin, seeded]]) {
    const page = buildCityPages(rows)[0];
    assert.equal(page.operators.length, 1, "one line for Tesla");
    assert.equal(page.carrying, 1, "counted once");
    assert.equal(page.operators[0].name, "Tesla Robotaxi");
    assert.equal(page.operators[0].recordedAs, "Round Rock", "the sourced row speaks");
  }
  // Two sourced rows, one with and one without the program: still one.
  assert.equal(buildCityPages([row({ name: "Austin", metro_area: "Austin Metro", company: TESLA, program: TESLA_PROG }), admin])[0].carrying, 1);
  // A company with two programs in the metro: a program-less row cannot be assigned, and is not guessed.
  const two = buildCityPages([
    row({ name: "A", metro_area: "M", company: TESLA, program: TESLA_PROG }),
    row({ name: "B", metro_area: "M", company: TESLA, program: prog("tesla-other", "Tesla Other") }),
    row({ name: "C", metro_area: "M", company: TESLA, program: null, ...NO_SOURCE }),
  ])[0];
  assert.equal(two.operators.length, 3);
});

test("service area is not shown: it has no source of its own", () => {
  const views = readFileSync("components/cities/CityViews.tsx", "utf8");
  assert.ok(!/service[ _]area/i.test(views));
  const page = buildCityPages([row({ name: "Austin", company: WAYMO, service_area_sq_mi: 90 })])[0];
  assert.ok(!("service_area_sq_mi" in page.operators[0]));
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
  assert.ok(!views.includes("\u2014"));
  assert.ok(readFileSync("components/sections/PageShell.tsx", "utf8").includes('{ label: "Cities", href: "/cities" }'));
  assert.ok(readFileSync("lib/revalidate-figures.ts", "utf8").includes('revalidatePath("/cities/[slug]", "page")'));
});

test("a service with a human driver in every car is shown with its mark and is not counted as carrying riders driverless", () => {
  const rows: CityRow[] = [
    row({ name: "San Francisco", metro_area: "San Francisco Bay Area", company: WAYMO, status: "public" }),
    row({ name: "Bay Area", metro_area: "San Francisco Bay Area", company: TESLA, program: prog("tesla-robotaxi", "Tesla Robotaxi"), status: "public", human_driver: true }),
  ];
  const [page] = buildCityPages(rows);
  assert.deepEqual([page.carrying, page.humanDriven], [1, 1]);
  const tesla = page.operators.find((o) => o.name === "Tesla Robotaxi")!;
  assert.deepEqual([tesla.humanDriver, tesla.status], [true, "public"], "its rider-access status is unchanged");
  assert.equal(page.operators.find((o) => o.name === "Waymo")!.humanDriver, false);
  assert.equal(
    citySummary(page),
    "One operator carries public riders in San Francisco Bay Area. One operator carries riders with a human driver in every car, and is not counted as driverless.",
  );
  // The only confirmed public operator is human-driven: no "0 operators",
  // and the two sentences agree.
  const [only] = buildCityPages([rows[1]]);
  assert.equal(
    citySummary(only),
    "No company or regulator source shows an operator carrying public riders without a human driver in San Francisco Bay Area yet. One operator carries riders with a human driver in every car, and is not counted as driverless.",
  );
  const [withEarlier] = buildCityPages([rows[1], row({ name: "San Francisco", metro_area: "San Francisco Bay Area", company: ZOOX, status: "employee" })]);
  assert.ok(citySummary(withEarlier).includes("yet. One operator is at an earlier stage. One operator carries riders with a human driver"));
  // Without the mark the same rows count two, as before.
  const [unmarked] = buildCityPages(rows.map((r) => ({ ...r, human_driver: false })));
  assert.deepEqual([unmarked.carrying, unmarked.humanDriven], [2, 0]);
  // A human-driven row known only from the press is in neither count.
  const [press] = buildCityPages([{ ...rows[1], status_source_tier: "press_reported" }]);
  assert.deepEqual([press.carrying, press.humanDriven, press.reported], [0, 0, 1]);
  const view = readFileSync("components/cities/CityViews.tsx", "utf8");
  assert.ok(view.includes("{o.humanDriver && (") && view.includes("Human driver on board"));
  assert.ok(readFileSync("lib/city-pages.ts", "utf8").includes("status_source_tier, human_driver, company:"));
});

test("a US city page links out to a map of where operators run, with credit, and ingests nothing from it", () => {
  const view = readFileSync("components/cities/CityViews.tsx", "utf8");
  assert.ok(view.includes('{page.country === "US" && (') && view.includes("{OUTSIDE_MAP.name} service map"));
  assert.ok(view.includes('url: "https://robotaxitracker.com/map"'));
  assert.ok(view.includes("are not used for any figure here"));
  // A link only: no code fetches the tracker.
  for (const file of ["lib/city-pages.ts", "scripts/update-city-status-sources.ts", "lib/refresh/polite-fetch.ts"]) {
    assert.ok(!readFileSync(file, "utf8").includes("robotaxitracker"), file);
  }
});

test("the index says how many statuses lack a source from the data, and nothing when none do", () => {
  assert.equal(unsourcedNote(0), "");
  assert.equal(unsourcedNote(1), ", and one status on file has no source yet");
  assert.equal(unsourcedNote(3), ", and 3 statuses on file have no source yet");
  const view = readFileSync("components/cities/CityViews.tsx", "utf8");
  assert.ok(view.includes("const unsourced = all.reduce((n, c) => n + c.unsourced, 0);") && !view.includes("most statuses are not sourced yet"));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall city page tests passed");
