// The landscape table agrees with the scoreboard.
// No database. Run: npx tsx scripts/test-landscape-figures.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { landscapeFigure, MEASURE_FOR_COLUMN, type SnapshotFigures } from "@/lib/landscape-figures";
import type { ScoreboardCell } from "@/lib/scoreboard";
import { bandOf, regulatorLatest, regulatorSentence, supervisionBands, type CpucComparisonSeries, type LandscapeProgram } from "@/lib/landscape-types";
import { COPY_DRAFTS } from "@/lib/copy-drafts";
import { SITE_AUTHOR } from "@/lib/site";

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

// Waymo as it stood on 2026-12-26: an August snapshot, December figures on the scoreboard.
const AUGUST: SnapshotFigures = { snapshot_date: "2026-08-15", cities_serving_public: 11, vehicle_count: 3000, weekly_rides: 500000, disclosure_quality: "company_disclosed" };
const cell = (value: number | null, asOf: string | null, tier: ScoreboardCell["tier"] = "company_disclosed"): ScoreboardCell => ({ value, asOf, tier, sourceUrl: value === null ? null : "https://example.com/s" });
const DECEMBER = { cities_live: cell(15, "2026-12-22"), fleet_size: cell(7000, "2026-12-22"), paid_rides: cell(925000, "2026-12-22") };

test("the regulator paragraph's counts come from the newest filed quarter, each with its filing, and the draft holds none (lane 58)", () => {
  const pt = (quarter: string, period_start: string, trips: number, source_url: string | null = `https://www.cpuc.ca.gov/${period_start}.zip`, trips_filed = true) => ({ quarter, period_start, trips, vmt: null, source_url, trips_filed });
  const waymo: CpucComparisonSeries = { key: "waymo", label: "Waymo (deployment tier)", tier: "deployment", points: [pt("Q3 2026", "2026-07-01", 4_083_283), pt("Q2 2026", "2026-04-01", 4_220_075)] };
  const zoox: CpucComparisonSeries = { key: "zoox", label: "Zoox (pilot tier)", tier: "pilot", points: [pt("Q2 2026", "2026-04-01", 9_000), pt("Q3 2026", "2026-07-01", 12_345)] };
  // The newest quarter, whatever order the rows arrive in, to the last digit, with its filing.
  const both = regulatorLatest([waymo, zoox]);
  assert.deepEqual(both.map(regulatorSentence), ["For Q3 2026, Waymo filed 4,083,283 trips in California.", "For Q3 2026, Zoox filed 12,345 trips in California."]);
  assert.deepEqual(both.map((l) => l.sourceUrl), ["https://www.cpuc.ca.gov/2026-07-01.zip", "https://www.cpuc.ca.gov/2026-07-01.zip"]);
  // A carrier a quarter behind says its own quarter.
  assert.equal(regulatorSentence(regulatorLatest([{ ...zoox, points: [pt("Q2 2026", "2026-04-01", 9_000)] }])[0]), "For Q2 2026, Zoox filed 9,000 trips in California.");
  // A newest row with no filing gives no count. The older, sourced quarter
  // is not put in its place (Codex review, pull request 170).
  const unsourced = { ...waymo, points: [pt("Q3 2026", "2026-07-01", 4_083_283, null), pt("Q2 2026", "2026-04-01", 4_220_075)] };
  assert.deepEqual(regulatorLatest([unsourced, zoox]).map((l) => l.name), ["Zoox"]);
  assert.deepEqual(regulatorLatest([{ ...waymo, points: [pt("Q3 2026", "2026-07-01", 4_083_283, "not an address")] }]), []);
  // A count rebuilt from the weekly rate is not what the carrier filed, and is not called that.
  assert.deepEqual(regulatorLatest([{ ...zoox, points: [pt("Q3 2026", "2026-07-01", 35_672, undefined, false)] }]), []);
  assert.deepEqual(regulatorLatest([{ ...zoox, points: [{ quarter: "Q3 2026", period_start: "2026-07-01", trips: 35_672, vmt: null, source_url: "https://www.cpuc.ca.gov/x.zip" }] }]), []);
  assert.equal((readFileSync("lib/landscape.ts", "utf8").match(/trips_filed: r\.trips_total != null/g) ?? []).length, 2);
  // No rows, or a carrier with none, says nothing about it.
  assert.deepEqual(regulatorLatest([]), []);
  assert.deepEqual(regulatorLatest([{ ...zoox, points: [] }]), []);
  // The draft is framing only: no trip count can go stale in it.
  const draft = COPY_DRAFTS.landscape_regulatory;
  assert.ok(!/\d[\d,.]*\s*(million|trips)|\d{1,3},\d{3}/.test(draft), "the regulator draft states a count");
  // The page links each count to its filing, and the Waymo rows carry theirs.
  const page = readFileSync("app/(public)/landscape/page.tsx", "utf8");
  assert.ok(page.includes("<a href={l.sourceUrl} target=\"_blank\" rel=\"noopener noreferrer\"") && page.includes("{regulatorCount(l)}"));
  const read = readFileSync("lib/landscape.ts", "utf8");
  assert.equal((read.match(/source:sources\(url\)/g) ?? []).length >= 2, true, "both the deployment and the pilot rows are read with their source");
});

test("the footer names who runs the site (lane 58)", () => {
  assert.equal(SITE_AUTHOR, "Kyle Getsiv");
  const shell = readFileSync("components/sections/PageShell.tsx", "utf8");
  assert.ok(shell.includes("<p>By {SITE_AUTHOR}</p>") && shell.indexOf("<p>By {SITE_AUTHOR}</p>") < shell.indexOf('href="mailto:'));
});

test("where the scoreboard has a figure the table shows it, with its own date", () => {
  assert.deepEqual(landscapeFigure("weeklyRides", AUGUST, DECEMBER), { value: 925000, approx: false, asOf: "2026-12-22", tier: "company_disclosed", fromScoreboard: true, sourceUrl: "https://example.com/s", qualifiers: [], ownProvenance: true });
  assert.equal(landscapeFigure("vehicles", AUGUST, DECEMBER).value, 7000);
  assert.equal(landscapeFigure("cities", AUGUST, DECEMBER).value, 15);
  for (const column of ["cities", "vehicles", "weeklyRides"] as const) {
    assert.equal(landscapeFigure(column, AUGUST, DECEMBER).value, DECEMBER[MEASURE_FOR_COLUMN[column] as keyof typeof DECEMBER].value, `${column} is the scoreboard's number`);
  }
});

test("a scoreboard figure dated the same day as the row needs no date of its own", () => {
  const same = landscapeFigure("vehicles", AUGUST, { fleet_size: cell(3000, "2026-08-15") });
  assert.deepEqual([same.value, same.asOf, same.fromScoreboard], [3000, null, true]);
  // A figure with only a recording date (asOf null) is still the scoreboard's, with no date to add.
  assert.equal(landscapeFigure("vehicles", AUGUST, { fleet_size: cell(3000, null) }).asOf, null);
});

test("where the scoreboard has nothing, the snapshot stands as before", () => {
  // An operator the scoreboard does not rank.
  assert.deepEqual(landscapeFigure("vehicles", { ...AUGUST, vehicle_count: 317, disclosure_quality: "press_reported" }, undefined), { value: 317, approx: true, asOf: null, tier: null, fromScoreboard: false, sourceUrl: null, qualifiers: [], ownProvenance: false });
  // A ranked operator whose cell is "not disclosed".
  assert.equal(landscapeFigure("weeklyRides", AUGUST, { paid_rides: cell(null, null, null) }).value, 500000);
  assert.equal(landscapeFigure("weeklyRides", AUGUST, {}).fromScoreboard, false);
  // No snapshot and no cell: not disclosed.
  assert.deepEqual(landscapeFigure("cities", null, undefined), { value: null, approx: false, asOf: null, tier: null, fromScoreboard: false, sourceUrl: null, qualifiers: [], ownProvenance: false });
  // No snapshot but a scoreboard figure: shown, with its date.
  assert.deepEqual([landscapeFigure("vehicles", null, DECEMBER).value, landscapeFigure("vehicles", null, DECEMBER).asOf], [7000, "2026-12-22"]);
});

test("a press vehicle count keeps its tilde whichever source it came from; other columns never carry one", () => {
  assert.equal(landscapeFigure("vehicles", AUGUST, { fleet_size: cell(21, null, "press_reported") }).approx, true);
  assert.equal(landscapeFigure("vehicles", AUGUST, { fleet_size: cell(2768, "2026-09-30") }).approx, false);
  assert.equal(landscapeFigure("cities", { ...AUGUST, disclosure_quality: "press_reported" }, undefined).approx, false);
  assert.equal(landscapeFigure("cities", AUGUST, { cities_live: cell(8, "2026-11-09", "press_reported") }).approx, false);
});

test("a replacement figure carries its own source and tier, and never borrows the snapshot's badge", () => {
  const august = { ...AUGUST, source_url: "https://example.com/august" };
  // A December figure from another document: its own provenance is shown.
  const dec = landscapeFigure("vehicles", august, { fleet_size: { value: 7000, asOf: "2026-12-22", tier: "company_disclosed", sourceUrl: "https://waymo.com/blog/2026/12/2026-year-in-review/" } });
  assert.deepEqual([dec.ownProvenance, dec.sourceUrl, dec.tier, dec.asOf], [true, "https://waymo.com/blog/2026/12/2026-year-in-review/", "company_disclosed", "2026-12-22"]);
  // A press figure replacing a company snapshot's number is labelled press, not company.
  const press = landscapeFigure("cities", august, { cities_live: { value: 8, asOf: "2026-11-09", tier: "press_reported", sourceUrl: "https://gcn.com/x" } });
  assert.deepEqual([press.ownProvenance, press.tier], [true, "press_reported"]);
  // The snapshot's own figure, coming back through the scoreboard: the row's badge already speaks for it.
  const own = landscapeFigure("vehicles", august, { fleet_size: { value: 3000, asOf: null, tier: "company_disclosed", sourceUrl: "https://example.com/august" } });
  assert.equal(own.ownProvenance, false);
  const ownDated = landscapeFigure("vehicles", august, { fleet_size: { value: 3000, asOf: "2026-08-15", tier: "company_disclosed", sourceUrl: "https://example.com/august" } });
  assert.equal(ownDated.ownProvenance, false);
  // Same date, another document: still its own provenance.
  const other = landscapeFigure("vehicles", august, { fleet_size: { value: 3100, asOf: "2026-08-15", tier: "press_reported", sourceUrl: "https://example.com/other" } });
  assert.equal(other.ownProvenance, true);
  // No snapshot at all: nothing to borrow from.
  assert.equal(landscapeFigure("vehicles", null, DECEMBER).ownProvenance, true);
});

test("a reviewed caveat or a narrower scope travels with the figure it qualifies", () => {
  const notes = { caveats: { fleet_size: "A floor: the source says \"more than\" or similar, so the true figure is higher." }, scopeNotes: { fleet_size: "Scope: US", paid_rides: "  " } };
  const f = landscapeFigure("vehicles", AUGUST, DECEMBER, notes);
  assert.deepEqual(f.qualifiers, ['A floor: the source says "more than" or similar, so the true figure is higher.', "Scope: US"]);
  assert.deepEqual(landscapeFigure("weeklyRides", AUGUST, DECEMBER, notes).qualifiers, [], "a blank note is not a qualifier");
  assert.deepEqual(landscapeFigure("cities", AUGUST, DECEMBER, notes).qualifiers, []);
  // A snapshot figure takes no scoreboard qualifier: it is not the scoreboard's figure.
  assert.deepEqual(landscapeFigure("vehicles", AUGUST, {}, notes).qualifiers, []);
  const table = readFileSync("components/landscape/OperatorTable.tsx", "utf8");
  assert.ok(table.includes("TIER_LABEL[f.tier].short") && table.includes("href={f.sourceUrl}") && table.includes("f.qualifiers.map"));
  // Shown as the scoreboard shows it: the first sentence only. The stored note for Waymo's cities ran on into a remark to the reviewer.
  // and the whole note stays one hover away, so a qualification past the first sentence is not lost.
  assert.ok(table.includes("<Tooltip content={q}>") && table.includes("{firstSentence(q)}</span>"));
  assert.ok(table.includes("firstSentence(q) === q.trim() ? ("), "a one-sentence note needs no tooltip");
  const page = readFileSync("app/(public)/landscape/page.tsx", "utf8");
  assert.ok(page.includes("figureNotes = { caveats: board.caveats, scopeNotes: board.scopeNotes };"));
  assert.ok(page.includes("caveats={figureNotes.caveats} scopeNotes={figureNotes.scopeNotes}"));
});

test("the page hands the scoreboard's cells to the table and survives the scoreboard being unreadable", () => {
  const page = readFileSync("app/(public)/landscape/page.tsx", "utf8");
  assert.ok(page.includes("const board = await getScoreboardLiveInput();"));
  assert.ok(page.includes("<OperatorTable programs={programs} scoreboardCells={scoreboardCells} caveats="));
  assert.ok(/try \{\s*const board = await getScoreboardLiveInput\(\);[\s\S]*?\} catch \(err\) \{/.test(page), "a failed read falls back to snapshots");
  const table = readFileSync("components/landscape/OperatorTable.tsx", "utf8");
  for (const column of ["cities", "vehicles", "weeklyRides"]) assert.ok(table.includes(`fig(p, "${column}")`), column);
  // None of the three columns reads the snapshot's number directly any more.
  assert.ok(!/fmtInt\(s\??\.vehicle_count|fmtCompact\(s\??\.weekly_rides|fmtInt\(s\??\.cities_serving_public/.test(table));
});

// --- lane 26: who is in the driver's seat ------------------------------------

const prog = (slug: string, name: string, supervision: string | null, publicCities: number | null) =>
  ({ id: slug, slug, display_name: name, snapshot: supervision === null ? null : { supervision, cities_serving_public: publicCities } }) as unknown as LandscapeProgram;
const TESLA = prog("tesla-robotaxi", "Tesla Robotaxi", "mixed", 8);
const WAYMO = prog("waymo-one", "Waymo One", "driverless", 15);
const AVRIDE = prog("avride", "Avride", "safety_operator", 1);
const bay = { program_slug: "tesla-robotaxi", name: "San Francisco Bay Area", human_driver: true, status: "public" };

test("a driverless program with a city where a human drives is also listed as supervised there, and never as a legal-driver service", () => {
  const g = supervisionBands([WAYMO, TESLA, AVRIDE], [bay, { program_slug: "tesla-robotaxi", name: "Austin", human_driver: false, status: "public" }]);
  assert.deepEqual(g.driverless_public, [{ id: "waymo-one", name: "Waymo One", qualifier: null }, { id: "tesla-robotaxi", name: "Tesla Robotaxi", qualifier: "not in San Francisco Bay Area" }]);
  assert.deepEqual(g.supervised_or_limited, [{ id: "tesla-robotaxi:human", name: "Tesla Robotaxi", qualifier: "in San Francisco Bay Area, where a human drives" }, { id: "avride", name: "Avride", qualifier: null }]);
  // The mark says who is driving, not what the law calls them.
  assert.deepEqual(g.legal_driver, []);
});

test("the mark changes nothing for a program that is not in the first band, and only a snapshot fills the third", () => {
  const g = supervisionBands([WAYMO, TESLA, AVRIDE], []);
  assert.deepEqual(g.legal_driver, []);
  assert.equal(g.driverless_public[1].qualifier, "mixed by market");
  // A safety-operator program with a marked city is listed once, as supervised, with no legal claim.
  const avride = supervisionBands([AVRIDE], [{ program_slug: "avride", name: "Dallas", human_driver: true, status: "public" }]);
  assert.deepEqual(avride, { driverless_public: [], supervised_or_limited: [{ id: "avride", name: "Avride", qualifier: null }], legal_driver: [] });
  // A marked city that is only announced, or paused, carries no riders and adds nothing.
  for (const status of ["announced", "paused"]) assert.equal(supervisionBands([TESLA], [{ ...bay, status }]).supervised_or_limited.length, 0);
  // A program whose snapshot says the human is the legal driver is listed once, in the third band.
  const all = supervisionBands([prog("x", "X", "human_is_legal_driver", 2)], [{ program_slug: "x", name: "Miami", human_driver: true, status: "public" }]);
  assert.deepEqual([all.legal_driver.length, all.driverless_public.length, all.supervised_or_limited.length], [1, 0, 0]);
  // Two marked cities are listed once each, in order.
  const two = supervisionBands([TESLA], [bay, { ...bay, name: "Los Angeles" }, bay]);
  assert.equal(two.supervised_or_limited[0].qualifier, "in Los Angeles, San Francisco Bay Area, where a human drives");
  assert.equal(bandOf(prog("none", "None", null, null)), "supervised_or_limited");
});

test("the strip reads the cities' human-driver mark", () => {
  assert.ok(readFileSync("app/(public)/landscape/page.tsx", "utf8").includes("<SupervisionStrip programs={programs} cities={allCities} />"));
  assert.ok(readFileSync("lib/landscape.ts", "utf8").includes("longitude, notes, human_driver, program:operator_programs"));
  assert.ok(readFileSync("components/landscape/SupervisionStrip.tsx", "utf8").includes("supervisionBands(programs, cities)"));
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall landscape figure tests passed");
