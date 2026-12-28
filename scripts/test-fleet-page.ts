// scripts/test-fleet-page.ts
// Lane 13: the fleet comparison's ordering and honesty rules. No database.
// Run with: npx tsx scripts/test-fleet-page.ts

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { buildFleetRows, figureLine, fleetSummary, usableHistory, type FleetHistoryRow, type FleetInput } from "@/lib/fleet-page";
import type { ScoreboardCell, SourceTier } from "@/lib/scoreboard";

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

const TODAY = "2026-12-24";
const cell = (value: number | null, tier: SourceTier | null = "company_disclosed", asOf: string | null = "2026-12-22", sourceUrl: string | null = "https://example.com/a"): ScoreboardCell => ({ value, asOf, tier, sourceUrl });
const op = (slug: string, name: string, fleet?: ScoreboardCell) => ({ slug, name, cells: fleet ? { fleet_size: fleet } : {} });
const input = (over: Partial<FleetInput> = {}): FleetInput => ({ operators: [], scopeNotes: {}, caveats: {}, historyBySlug: {}, asOfCells: [], ...over });
const hist = (over: Partial<FleetHistoryRow> = {}): FleetHistoryRow => ({ value: 1000, as_of: "2026-06-30", source_tier: "company_disclosed", scope: "worldwide", notes: null, source_url: "https://example.com/h", ...over });

test("company and regulator figures are ordered by size; press and community follow, labeled; not disclosed is last", () => {
  const rows = buildFleetRows(
    input({
      operators: [
        op("tesla", "Tesla"),
        op("zoox", "Zoox", cell(9000, "press_reported")),
        op("weride", "WeRide", cell(1300)),
        op("waymo", "Waymo", cell(7000)),
        op("pony", "Pony AI", cell(2000, "regulatory")),
        op("apollo", "Apollo Go", cell(50000, "community_tracked")),
        op("avride", "Avride"),
      ],
    }),
    TODAY,
  );
  assert.deepEqual(rows.map((r) => r.slug), ["waymo", "pony", "weride", "apollo", "zoox", "avride", "tesla"]);
  assert.deepEqual(rows.map((r) => r.ranked), [true, true, true, false, false, false, false]);
  // A press figure larger than every company figure still does not lead.
  assert.equal(rows[0].headline!.value, 7000);
});

test("ties keep name order, whatever order the operators arrive in", () => {
  const a = [op("b", "Bravo", cell(100)), op("a", "Alpha", cell(100)), op("d", "Delta"), op("c", "Charlie")];
  for (const ops of [a, [...a].reverse()]) assert.deepEqual(buildFleetRows(input({ operators: ops }), TODAY).map((r) => r.name), ["Alpha", "Bravo", "Charlie", "Delta"]);
});

test("the headline is the scoreboard's fleet cell, with its date, tier, source, scope and note", () => {
  const rows = buildFleetRows(
    input({
      operators: [op("weride", "WeRide", cell(1300, "company_disclosed", "2026-04-30T00:00:00+00:00", " https://example.com/w "))],
      scopeNotes: { weride: { fleet_size: "Scope: robotaxis only" } },
      caveats: { weride: { fleet_size: " A floor: the source says approximately. " } },
      asOfCells: ["weride:fleet_size"],
    }),
    TODAY,
  );
  assert.deepEqual(rows[0].headline, { value: 1300, asOf: "2026-04-30", tier: "company_disclosed", sourceUrl: "https://example.com/w", dated: true, scope: "robotaxis only", note: "A floor: the source says approximately." });
  assert.equal(figureLine(rows[0].headline!), "1,300 as of 2026-04-30 (company disclosed)");
});

test("a cell with no value, no date, no tier or no source link is not disclosed, never a number", () => {
  for (const c of [cell(null), cell(500, null), cell(500, "company_disclosed", null), cell(500, "company_disclosed", "2026-12-01", null), cell(500, "company_disclosed", "2026-12-01", "not a link")]) {
    const row = buildFleetRows(input({ operators: [op("x", "X", c)] }), TODAY)[0];
    assert.equal(row.headline, null);
    assert.equal(row.ranked, false);
    assert.equal(row.stale, false);
  }
});

test("a figure older than 100 days is marked", () => {
  const rows = buildFleetRows(input({ operators: [op("old", "Old", cell(10, "company_disclosed", "2026-08-01")), op("new", "New", cell(5, "company_disclosed", "2026-12-01"))] }), TODAY);
  assert.deepEqual(rows.map((r) => [r.slug, r.stale]), [["old", true], ["new", false]]);
});

test("the history shows only figures with a source link and a known tier, newest first", () => {
  const shown = usableHistory([
    hist({ value: 900, as_of: "2026-03-31" }),
    hist({ value: 1300, as_of: "2026-04-30T12:00:00Z", scope: "robotaxis", notes: " Approximate. " }),
    hist({ value: 1, source_url: null }),
    hist({ value: 2, source_url: "ftp://x" }),
    hist({ value: 3, source_tier: "rumour" }),
    hist({ value: Number.NaN }),
    hist({ value: 1250, as_of: "2026-04-30", source_tier: "press_reported" }),
  ]);
  assert.deepEqual(shown.map((f) => [f.value, f.asOf, f.tier]), [
    [1300, "2026-04-30", "company_disclosed"],
    [1250, "2026-04-30", "press_reported"],
    [900, "2026-03-31", "company_disclosed"],
  ]);
  assert.equal(shown[0].scope, "robotaxis");
  assert.equal(shown[0].note, "Approximate.");
  assert.equal(shown[2].scope, null, "worldwide is not a scope worth stating");
});

test("an operator with nothing on file has no headline and an empty history", () => {
  const row = buildFleetRows(input({ operators: [op("tesla", "Tesla")], historyBySlug: {} }), TODAY)[0];
  assert.equal(row.headline, null);
  assert.deepEqual(row.history, []);
});

test("the summary counts each kind once and says nothing it cannot", () => {
  const rows = buildFleetRows(input({ operators: [op("a", "A", cell(10)), op("b", "B", cell(20)), op("c", "C", cell(5, "press_reported")), op("d", "D")] }), TODAY);
  assert.equal(fleetSummary(rows), "2 operators have a fleet figure from the company or a regulator. One more has one only from the press or a community tracker. One has disclosed none.");
  assert.equal(fleetSummary(buildFleetRows(input({ operators: [op("a", "A", cell(10))] }), TODAY)), "One operator has a fleet figure from the company or a regulator.");
  assert.equal(fleetSummary(buildFleetRows(input({ operators: [op("d", "D")] }), TODAY)), "No operators have a fleet figure from the company or a regulator. One has disclosed none.");
});

test("the page reads the scoreboard's own figures, is in the navigation, and is refreshed with them", () => {
  const lib = readFileSync("lib/fleet-page.ts", "utf8");
  assert.ok(lib.includes("await getScoreboardLiveInput()") && lib.includes("operators: live.ranked"));
  assert.ok(lib.includes('.eq("metric", "fleet_size")'));
  assert.ok(readFileSync("components/sections/PageShell.tsx", "utf8").includes('{ label: "Fleet", href: "/fleet" }'));
  assert.ok(readFileSync("lib/revalidate-figures.ts", "utf8").includes('revalidatePath("/fleet")'));
  const view = readFileSync("components/fleet/FleetView.tsx", "utf8");
  // Until lane 36b the page said regulator registrations were not shown. One regulator's
  // count now is, in its own section, and the introduction says where and what it is not.
  assert.ok(view.includes("Not disclosed") && view.includes("is shown") && view.includes("it is not a fleet size and is not part of this table"));
  assert.ok(!view.includes("\u2014") && !readFileSync("app/(public)/fleet/page.tsx", "utf8").includes("\u2014"), "no em dash in the page's copy");
});

test("a date is the figure's own only when the scoreboard says so; otherwise it reads as recorded", () => {
  const ops = [op("tesla", "Tesla", cell(500, "company_disclosed", "2026-08-15")), op("waymo", "Waymo", cell(7000, "company_disclosed", "2026-12-22"))];
  const rows = buildFleetRows(input({ operators: ops, asOfCells: ["waymo:fleet_size", "tesla:paid_rides"] }), TODAY);
  const by = Object.fromEntries(rows.map((r) => [r.slug, r.headline!]));
  assert.equal(by.waymo.dated, true);
  assert.equal(by.tesla.dated, false, "another measure's key must not date the fleet figure");
  assert.equal(figureLine(by.tesla), "500 recorded 2026-08-15 (company disclosed)");
  // Figures from disclosed_metrics carry their own date.
  assert.ok(usableHistory([{ value: 1, as_of: "2026-01-01", source_tier: "regulatory", scope: "worldwide", notes: null, source_url: "https://example.com/a" }])[0].dated);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall fleet page tests passed");
