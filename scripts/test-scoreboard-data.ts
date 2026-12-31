// scripts/test-scoreboard-data.ts
// Offline tests for the scoreboard's real-data mapping
// (plans/lane-1-scoreboard-live.md). Pure functions, no database.
// Run with: npx tsx scripts/test-scoreboard-data.ts

import { strict as assert } from "assert";
import {
  asOfRange,
  STALE_AFTER_DAYS,
  figuresForProgram,
  METRIC_FOR_MEASURE,
  type MetricForScoreboard,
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
import { DISCLOSED_METRIC_SLUGS, metricOptionsFor } from "@/lib/disclosed-metric-slugs";
import { firstSentence } from "@/components/scoreboard/Scoreboard";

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

// The threshold was 120 days in lane 1. The data refresh plan requires 100,
// so the rule was tightened and this test with it (pull request 23).
test("5. stale rule: 100 days is not stale, 101 is; the reference date is a parameter", () => {
  assert.equal(STALE_AFTER_DAYS, 100);
  // 2026-08-15 + 100 days = 2026-11-23.
  assert.equal(isStale("2026-08-15", "2026-11-23"), false);
  assert.equal(isStale("2026-08-15", "2026-11-24"), true);
  // The plan's own example: a September 24 figure on a January 4 launch is 102 days old.
  assert.equal(isStale("2026-09-24", "2027-01-04"), true);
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

// --- per-figure rows (lane 6) ----------------------------------------------

const metric = (over: Partial<MetricForScoreboard> = {}): MetricForScoreboard => ({
  metric: "fleet_size",
  value: 2768,
  as_of: "2026-09-30",
  source_tier: "company_disclosed",
  scope: "worldwide",
  source_url: "https://example.com/filing",
  ...over,
});

test("with no per-figure rows, figures are exactly the snapshot's", () => {
  const s = snap();
  const f = figuresForProgram(s, []);
  assert.deepEqual(f.cells, snapshotToCells(s));
  assert.deepEqual(f.datedAsOf, []);
  assert.deepEqual(f.withheld, []);
});

test("a per-figure row fills a cell the snapshot leaves empty, with its own date, tier and source", () => {
  const f = figuresForProgram(snap({ vehicle_count: null }), [metric()]);
  assert.deepEqual(f.cells.fleet_size, { value: 2768, asOf: "2026-09-30", tier: "company_disclosed", sourceUrl: "https://example.com/filing" });
  assert.deepEqual(f.datedAsOf, ["fleet_size"]);
  // The other three cells still come from the snapshot.
  assert.equal(f.cells.paid_rides.asOf, "2026-08-15");
});

test("a program with no snapshot at all can be shown from per-figure rows alone", () => {
  const f = figuresForProgram(null, [metric(), metric({ metric: "weekly_rides", value: 500000 })]);
  assert.equal(f.cells.fleet_size.value, 2768);
  assert.equal(f.cells.paid_rides.value, 500000);
  assert.equal(f.cells.cities_live.value, null);
});

test("between equals in trust, the newer figure is shown, and a tie goes to the per-figure row", () => {
  // Snapshot is dated 2026-08-15, company disclosed, fleet 100.
  assert.equal(figuresForProgram(snap(), [metric({ as_of: "2026-09-30" })]).cells.fleet_size.value, 2768);
  assert.equal(figuresForProgram(snap(), [metric({ as_of: "2026-08-15" })]).cells.fleet_size.value, 2768);
  const older = figuresForProgram(snap(), [metric({ as_of: "2026-04-30" })]);
  assert.equal(older.cells.fleet_size.value, 100);
  assert.deepEqual(older.datedAsOf, []);
});

test("the newest of several rows for a measure is the one used", () => {
  const f = figuresForProgram(null, [metric({ as_of: "2026-06-30", value: 1975 }), metric({ as_of: "2026-09-30", value: 2768 }), metric({ as_of: "2026-03-31", value: 1300 })]);
  assert.equal(f.cells.fleet_size.value, 2768);
});

// Reference: third-party figures never drive headline surfaces (Tiger Global 450K).
test("a press figure never displaces a company or regulator figure, even a newer one", () => {
  const press = metric({ metric: "weekly_rides", value: 450000, as_of: "2026-10-01", source_tier: "press_reported" });
  const company = metric({ metric: "weekly_rides", value: 400000, as_of: "2026-02-04" });
  assert.equal(figuresForProgram(null, [press, company]).cells.paid_rides.value, 400000);
  // Against a company-disclosed snapshot figure (50 rides, August) too.
  assert.equal(figuresForProgram(snap(), [press]).cells.paid_rides.value, 50);
  // And a company figure displaces a press snapshot figure whatever the dates.
  const f = figuresForProgram(snap({ disclosure_quality: "press_reported" }), [metric({ as_of: "2026-01-31" })]);
  assert.equal(f.cells.fleet_size.value, 2768);
});

test("a press figure is shown, labeled, when it is all there is", () => {
  const f = figuresForProgram(null, [metric({ source_tier: "press_reported", value: 4000 })]);
  assert.equal(f.cells.fleet_size.value, 4000);
  assert.equal(f.cells.fleet_size.tier, "press_reported");
});

test("a per-figure row with no source, or an unknown tier, is never shown, and the cell is withheld", () => {
  for (const bad of [metric({ source_url: null }), metric({ source_url: "not a link" }), metric({ source_tier: "official" })]) {
    const f = figuresForProgram(null, [bad]);
    assert.equal(f.cells.fleet_size.value, null);
    assert.deepEqual(f.withheld, ["fleet_size"]);
  }
  // With a sourced snapshot figure behind it, that one shows and nothing is withheld.
  const f = figuresForProgram(snap(), [metric({ source_url: null })]);
  assert.equal(f.cells.fleet_size.value, 100);
  assert.deepEqual(f.withheld, []);
});

test("a figure narrower than worldwide carries a scope note; a worldwide one does not", () => {
  assert.deepEqual(figuresForProgram(null, [metric({ scope: "US" })]).scopeNotes, { fleet_size: "Scope: US" });
  assert.deepEqual(figuresForProgram(null, [metric({ scope: "Worldwide" })]).scopeNotes, {});
});

test("rows for other metrics are ignored, and each measure reads only its own slug", () => {
  const f = figuresForProgram(null, [metric({ metric: "cumulative_trips", value: 20000000 }), metric({ metric: "autonomous_miles_cumulative", value: 339000000 }), metric({ metric: "cities_count", value: 15 })]);
  assert.equal(f.cells.fleet_size.value, null);
  assert.equal(f.cells.driverless_miles.value, 339000000);
  assert.equal(f.cells.cities_live.value, 15);
  assert.deepEqual(Object.values(METRIC_FOR_MEASURE).sort(), ["autonomous_miles_cumulative", "cities_count", "fleet_size", "weekly_rides"]);
});

test("the scoreboard input carries which cells are dated as of, and a per-figure row can decide a row leader", () => {
  const programs: ProgramForScoreboard[] = RANKED_PROGRAMS.map((slug, i) => ({
    slug,
    display_name: slug,
    snapshot: i === 0 ? snap() : null,
    metrics: i === 1 ? [metric({ value: 2768 })] : [],
  }));
  const input = programsToScoreboardInput(programs);
  assert.deepEqual(input.asOfCells, [`${RANKED_PROGRAMS[1]}:fleet_size`]);
  const board = buildScoreboard(input.ranked);
  const fleetRow = board.rows.find((r) => r.measure === "fleet_size")!;
  assert.deepEqual(fleetRow.leaders, [RANKED_PROGRAMS[1]]);
  // A stale check uses the figure's own date.
  assert.deepEqual(staleCellKeys(input.ranked, "2027-02-15").includes(`${RANKED_PROGRAMS[1]}:fleet_size`), true);
});

// Codex review, pull request 24.
test("a per-figure row's reviewed caveat travels with the figure, and only with that figure", () => {
  const f = figuresForProgram(snap(), [
    metric({ metric: "cities_count", value: 30, as_of: "2026-10-31", notes: "'Global footprint' includes cities where it is only testing. Second sentence." }),
    metric({ as_of: "2026-09-30", notes: "  " }),
  ]);
  assert.deepEqual(f.caveats, { cities_live: "'Global footprint' includes cities where it is only testing. Second sentence." });
  // A snapshot figure has no reviewed caveat, and a losing row's caveat is not shown.
  const older = figuresForProgram(snap(), [metric({ as_of: "2026-01-01", notes: "A floor." })]);
  assert.deepEqual(older.caveats, {});
  const input = programsToScoreboardInput([{ slug: "apollo-go", display_name: "Apollo Go", snapshot: null, metrics: [metric({ metric: "cities_count", value: 30, notes: "Includes test cities." })] }]);
  assert.deepEqual(input.caveats, { "apollo-go": { cities_live: "Includes test cities." } });
});

test("the line shown in a cell is the caveat's first sentence", () => {
  assert.equal(firstSentence("A floor: the source says \"more than\". The true figure is higher."), "A floor: the source says \"more than\".");
  assert.equal(firstSentence("No full stop here"), "No full stop here");
  assert.equal(firstSentence("Converted from 390.5 million km. More."), "Converted from 390.5 million km.");
});

// Codex review, pull request 23: a corrected or withdrawn figure must not
// stay public until the hourly rebuild.
test("every admin action that changes what the scoreboard and profiles read refreshes them", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  const helper = fs.readFileSync("lib/revalidate-figures.ts", "utf8");
  // The scoreboard moved to the homepage on 2026-12-22 (lane 7); the helper
  // refreshes "/" and the Waymo deep dive where it used to name /scoreboard.
  assert.ok(helper.includes('revalidatePath("/")'));
  assert.ok(helper.includes('revalidatePath("/waymo")'));
  assert.ok(helper.includes('revalidatePath("/operators/[slug]", "page")'));
  const dirs = ["disclosed-metrics", "snapshots", "cities", "programs"];
  for (const dir of dirs) {
    for (const page of ["new/page.tsx", "[id]/page.tsx"]) {
      const src = fs.readFileSync(`app/admin/(protected)/${dir}/${page}`, "utf8");
      const actions = (src.match(/"use server";/g) ?? []).length;
      const refreshes = (src.match(/revalidateOperatorPages\(\);/g) ?? []).length;
      assert.ok(actions > 0, `${dir}/${page}: expected a server action`);
      assert.equal(refreshes, actions, `${dir}/${page}: ${actions} action(s), ${refreshes} refresh call(s)`);
    }
  }
  assert.ok(fs.readFileSync("app/admin/(protected)/earnings/[id]/page.tsx", "utf8").includes("revalidateOperatorPages();"));
});

// Codex review, pull request 24.
test("every slug the scoreboard reads is one the admin editor offers, and an editor always offers a row's own slug", () => {
  for (const slug of Object.values(METRIC_FOR_MEASURE)) {
    assert.ok((DISCLOSED_METRIC_SLUGS as readonly string[]).includes(slug), `${slug} is not in the editor's list`);
  }
  assert.ok(metricOptionsFor("autonomous_miles_cumulative").includes("autonomous_miles_cumulative"));
  assert.deepEqual(metricOptionsFor("something_new").slice(-1), ["something_new"]);
  assert.equal(metricOptionsFor("fleet_size").filter((m) => m === "fleet_size").length, 1);
  assert.deepEqual(metricOptionsFor(null), [...DISCLOSED_METRIC_SLUGS]);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  const edit = fs.readFileSync("app/admin/(protected)/disclosed-metrics/[id]/page.tsx", "utf8");
  assert.ok(edit.includes("metricOptionsFor(row.metric)"), "the edit form must offer the row's own metric");
  assert.ok(!/const METRICS = \[/.test(edit + fs.readFileSync("app/admin/(protected)/disclosed-metrics/new/page.tsx", "utf8")), "no private metric list in the forms");
});

// --- lane 7: the scoreboard is the homepage ----------------------------------

test("the homepage is the scoreboard, and the old homepage is whole at /waymo", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  const home = fs.readFileSync("app/page.tsx", "utf8");
  assert.ok(home.includes("<WhoIsAhead />"));
  // The big ride count that opened the old homepage (ThesisHero) is gone from /waymo too: the owner
  // asked for a title there and moved the count into the ribbon, KeyStats (2026-12-30, lane 73a).
  const sections = ["Thesis", "KeyStats", "NationalTrajectory", "Operations", "RecentMilestones"];
  for (const sec of sections) assert.ok(!home.includes(`<${sec} />`), `${sec} is still on the homepage`);
  const waymo = fs.readFileSync("app/(public)/waymo/page.tsx", "utf8");
  // Re-pointed by lane 65 (the owner's ask of 2026-12-29): the ribbon now
  // sits directly under the big number, above the opening paragraphs, and
  // takes a prop. Every old section is still on /waymo; the order is the
  // owner's new one, which scripts/test-deep-dives.ts holds in full.
  const at = (sec: string) => waymo.search(new RegExp(`<${sec}[ />]`));
  assert.ok(sections.every((sec) => at(sec) > 0), "every old section is on /waymo");
  const newOrder = ["DeepDiveTitle", "KeyStats", "Thesis", "NationalTrajectory", "Operations", "RecentMilestones"].map(at);
  assert.deepEqual([...newOrder].sort((a, b) => a - b), newOrder, "in the owner's order of 2026-12-29");
});

test("/scoreboard sends readers to the homepage with a redirect that can be taken back", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src = (require("fs") as typeof import("fs")).readFileSync("app/(public)/scoreboard/page.tsx", "utf8");
  assert.ok(/\bredirect\("\/"\)/.test(src));
  assert.ok(!/permanentRedirect\(/.test(src), "a permanent redirect is cached by browsers");
});

test("the navigation links only to routes that exist, and to no homepage anchor", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  const shell = fs.readFileSync("components/sections/PageShell.tsx", "utf8");
  const hrefs = [...shell.matchAll(/href: "([^"]+)"/g)].map((m) => m[1]).concat([...shell.matchAll(/href="(\/[^"]*)"/g)].map((m) => m[1]));
  // The Waymo page is reached through the deep dives index since lane 34.
  assert.ok(hrefs.includes("/") && hrefs.includes("/deep-dives"));
  for (const href of new Set(hrefs)) {
    assert.ok(!href.includes("#"), `${href} points at a homepage section that moved`);
    if (href === "/") continue;
    assert.ok(fs.existsSync(`app/(public)${href}/page.tsx`), `${href} has no page`);
  }
});

test("both city forms save the status source and date, and an old source is never dropped by the picker", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("fs") as typeof import("fs");
  for (const f of ["app/admin/(protected)/cities/[id]/page.tsx", "app/admin/(protected)/cities/new/page.tsx"]) {
    const src = fs.readFileSync(f, "utf8");
    assert.ok(src.includes('status_source_id: (formData.get("status_source_id") as string) || null'), f);
    assert.ok(src.includes('status_as_of: (formData.get("status_as_of") as string) || null'), f);
    assert.ok(src.includes('name="status_source_id"') && src.includes('name="status_as_of"'), f);
    assert.ok(src.includes('status_source_tier: (formData.get("status_source_tier") as string) || null'), f);
    for (const tier of ["company_disclosed", "regulatory", "press_reported", "community_tracked"]) assert.ok(src.includes(`<option value="${tier}">`), `${f}: ${tier}`);
  }
  const edit = fs.readFileSync("app/admin/(protected)/cities/[id]/page.tsx", "utf8");
  assert.ok(edit.includes("!sources.some((s) => s.id === city.status_source_id)"), "a source outside the newest 100 is fetched and listed");
});

if (failures > 0) {
  console.error(`\n${failures} scoreboard data test(s) failed`);
  process.exit(1);
}
console.log("\nAll scoreboard data tests passed");
