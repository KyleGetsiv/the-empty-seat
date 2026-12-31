// Waymo unit economics, the third model (lane 67b). No database, no network.
// Run: npx tsx scripts/test-unit-economics.ts
// Plan: plans/lane-67-unit-economics.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { costSourceDetail, INPUTS, LINES, START, modelDollars, modelShare, modelYears, readInput, readRides, unitRides, unitStatement, unitTakeaway, unitVehicles, type UnitVehicle } from "@/lib/waymo-unit-economics";
import { buildVehicleViews, type VehicleRow } from "@/lib/vehicles";
import { PAGE_COPY } from "@/lib/page-copy";
import type { UtilizationPoint } from "@/lib/waymo-utilization";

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

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const SRC = { url: "https://example.com/tnw", publisher: "The Next Web" };
const car = (name: string, cost: number | null, status = "in_service"): VehicleRow => ({
  id: name, slug: name.toLowerCase(), name, status, maker: null, base_vehicle: null, driver_system: null, summary: null, image_path: null, as_of: "2026-05-28", source_tier: "press_reported", sort_order: name === "Ojai" ? 1 : 2, source: SRC,
  facts: cost === null ? [] : [{ fact: "cost_usd", value: cost, bound: "approximate", is_estimate: true, stated_by: "Morgan Stanley", as_of: "2026-05-28", source_tier: "press_reported", source: SRC }],
});

test("1. each line is one multiplication or division of the inputs", () => {
  const s = unitStatement(30, 125000, START);
  assert.ok(near(s.revenue, 30 * 365 * 20), "rides a day, times 365, times the fare");
  // The owner, 2026-12-30: cost by the hour, about $15, and far more vehicles per agent,
  // from what Waymo said of its own staffing (about 70 on duty for 3,000 vehicles).
  assert.equal(START.vehiclesPerRemoteAgent, 43);
  assert.equal(START.remoteCostPerHour, 15);
  assert.ok(near(s.remoteAssistance, (15 * 24 * 365) / 43), "one seat, every hour of the year, shared by the vehicles it covers");
  assert.ok(near(s.insurance, s.revenue * 0.1));
  // Miles moved from 35,000 to 69,000 with the owner's yes (2026-12-30, lane 73b): Waymo's own
  // statement of its fleet's weekly miles implies about that many per vehicle.
  assert.equal(START.milesPerYear, 69000);
  assert.ok(near(s.charging, 69000 * 0.44 * 0.24));
  assert.ok(near(s.repairs, 2000));
  assert.ok(near(s.depotAndField, 40 * 365), "depot, cleaning and field operations, per vehicle per day, times 365");
  // Cleaning is inside the depot figure, so it is not a line of its own: two lines would count it twice (lane 69c).
  assert.ok(!("cleaning" in s) && !("cleansPerWeek" in START) && !("costPerClean" in START));
  assert.ok(near(s.operatingCosts, s.remoteAssistance + s.insurance + s.charging + s.repairs + s.depotAndField));
  assert.ok(near(s.beforeDepreciation, s.revenue - s.operatingCosts));
  assert.ok(near(s.depreciation, 125000 / 4));
  assert.ok(near(s.afterDepreciation, s.beforeDepreciation - s.depreciation));
  assert.ok(near(s.marginBefore as number, s.beforeDepreciation / s.revenue) && near(s.paybackYears as number, 125000 / s.beforeDepreciation));
  // A dearer vehicle changes only its own cost line and what follows it.
  const dear = unitStatement(30, 200000, START);
  assert.ok(near(dear.beforeDepreciation, s.beforeDepreciation) && near(dear.depreciation, 50000) && dear.afterDepreciation < s.afterDepreciation);
});

test("2. a vehicle that cannot pay for itself is said to, and nothing divides by zero", () => {
  const idle = unitStatement(1, 125000, START);
  assert.ok(idle.beforeDepreciation < 0 && idle.paybackYears === null && idle.afterDepreciation < 0);
  assert.equal(modelYears(idle.paybackYears), "none at these inputs");
  const none = unitStatement(0, 125000, { ...START, fare: 0 });
  assert.ok(none.marginBefore === null && none.marginAfter === null && modelShare(none.marginAfter) === "n/a");
  assert.equal(modelDollars(-1234), "($1,200)");
  assert.equal(modelDollars(136554), "$136,600");
  const v: UnitVehicle = { name: "Ojai", cost: 125000, costText: "~$125,000", estimateBy: "estimate by Morgan Stanley", source: { url: "u", label: "l", tierWord: "press" } };
  assert.ok(unitTakeaway(v, idle).includes("a contribution loss of") && unitTakeaway(v, idle).includes("after depreciation"));
});

test("3. the first sentence says model before any number, and the result is named as a finance reader names it", () => {
  const v: UnitVehicle = { name: "Ojai", cost: 125000, costText: "~$125,000", estimateBy: "estimate by Morgan Stanley", source: { url: "u", label: "l", tierWord: "press" } };
  const line = unitTakeaway(v, unitStatement(30, 125000, START));
  assert.equal(line, "Model, at these inputs: one Ojai earns $219,000 in revenue a year and $138,900 in contribution profit after depreciation, a 63% margin.");
  assert.ok(line.toLowerCase().indexOf("model") < line.search(/\d/));
  // The owner, 2026-12-29: "use language and terms more common among finance professionals". He chose contribution margin.
  // (This test used to forbid the words profit and margin; the owner's instruction replaces that rule.)
  assert.deepEqual(LINES.map((l) => l.label), ["Revenue", "Remote assistance", "Insurance", "Charging", "Repairs", "Depot, cleaning and field operations", "Contribution profit", "Depreciation", "Contribution profit after depreciation"]);
  const copy = PAGE_COPY.unitEconomics;
  assert.ok(copy.shareBefore === "Contribution margin" && copy.shareAfter === "Contribution margin after depreciation" && copy.payback === "Payback period");
  // What it must still never claim: a figure after overhead.
  const shown = [line, ...Object.values(copy), ...LINES.map((l) => l.label)].join(" ").toLowerCase();
  assert.ok(!/\bnet (income|profit)\b|\bebitda\b|\bebit\b|\bgross (profit|margin)\b/.test(shown) && !/left (for|before|from)/.test(shown));
  assert.ok(copy.notProfit.includes("excludes fixed costs") && copy.notProfit.includes("It is not operating income."));
});

test("4. every input says where its starting value comes from, and a bad entry never reaches the arithmetic", () => {
  for (const i of INPUTS) {
    assert.ok(i.start >= i.min && i.start <= i.max, i.key);
    assert.ok(i.source === null || /^https:\/\//.test(i.source.url), i.key);
  }
  assert.equal(new Set(INPUTS.map((i) => i.key)).size, Object.keys(START).length);
  // The owner, 2026-12-30: "use generic assumptions" and credit no one on the page.
  // Every input is this site's assumption. Four sit beside a public statement or figure and link to it.
  assert.ok(INPUTS.every((i) => i.basis === "site"));
  assert.deepEqual(INPUTS.filter((i) => i.source !== null).map((i) => i.key), ["vehiclesPerRemoteAgent", "milesPerYear", "kwhPerMile", "depotPerDay"]);
  const remote = INPUTS.find((i) => i.key === "vehiclesPerRemoteAgent");
  assert.ok(remote?.source?.url.startsWith("https://waymo.com/"));
  // A company's figure is printed only from a record with a source, a date and a tier. The two figures behind
  // this assumption are not on file as records, so no label prints them (Codex review, pull request 197).
  for (const i of INPUTS) assert.ok(!/\d{2,}/.test((i.source?.label ?? "").replace(/\b20\d\d\b/g, "")), `${i.key}: "${i.source?.label}" prints a figure`);
  for (const file of ["components/waymo/UnitEconomics.tsx", "lib/page-copy.ts", "lib/copy-drafts.ts"]) assert.ok(!/duan|robonomics/i.test(readFileSync(file, "utf8")), `${file} credits no one`);
  assert.ok(!INPUTS.some((i) => /duan|robonomics/i.test(`${i.label} ${i.source?.label ?? ""} ${i.source?.url ?? ""}`)));
  const fare = INPUTS[0];
  assert.deepEqual(readInput(fare, " 25 "), { value: 25 });
  for (const bad of ["", "abc", "-5", "0", "1e3", "999"]) assert.ok("problem" in readInput(fare, bad), bad);
  assert.deepEqual(readRides("31.5"), { value: 31.5 });
  for (const bad of ["", "0", "500", "x"]) assert.ok("problem" in readRides(bad), bad);
});

test("5. a column only for a vehicle in service with a cost on file, and the cost keeps its source", () => {
  const cars = unitVehicles(buildVehicleViews([car("Jaguar I-PACE", 200000), car("Ojai", 125000), car("Hyundai Ioniq 5", 90000, "announced"), car("Model X", null)]));
  assert.deepEqual(cars.map((c) => [c.name, c.cost, c.costText, c.estimateBy]), [["Ojai", 125000, "~$125,000", "estimate by Morgan Stanley"], ["Jaguar I-PACE", 200000, "~$200,000", "estimate by Morgan Stanley"]]);
  assert.deepEqual(cars[0].source, { url: "https://example.com/tnw", label: "The Next Web, May 2026", tierWord: "press", detail: "The Next Web, May 2026, press" });
  assert.deepEqual(unitVehicles([]), []);
});

test("6. the starting rides figure is the site's own, for the latest fleet date", () => {
  const point = (asOf: string, v: number) => ({ fleet: { asOf }, ridesPerVehiclePerDay: v }) as unknown as UtilizationPoint;
  assert.deepEqual(unitRides([point("2026-11-10", 33.26), point("2026-02-01", 21)]), { value: 33.3, asOf: "Nov 2026" });
  assert.equal(unitRides([]), null);
});

test("8. a vehicle's cost shows the word source, with who estimated it in the link", () => {
  // The owner, 2026-12-30: "just the text source instead of the long explanation".
  const v: UnitVehicle = { name: "Ojai", cost: 125000, costText: "~$125,000", estimateBy: "estimate by Morgan Stanley", source: { url: "https://example.com/a", label: "The Next Web, May 2026", tierWord: "press" } };
  assert.equal(costSourceDetail(v), "estimate by Morgan Stanley, The Next Web, May 2026, press");
  assert.equal(costSourceDetail({ ...v, estimateBy: null, source: { ...v.source, tierWord: null } }), "The Next Web, May 2026");
  const src = readFileSync("components/waymo/UnitEconomics.tsx", "utf8");
  assert.ok(src.includes("title={costSourceDetail(v)}") && src.includes("aria-label={`Source: ${costSourceDetail(v)}`}"));
  assert.ok(!src.includes("{v.source.label}"), "the long line is not printed");
});

test("7. the section is marked a model, never bold, drawn only with its inputs on file, and kept out of the data files", () => {
  const src = readFileSync("components/waymo/UnitEconomics.tsx", "utf8");
  assert.ok(src.includes("if (vehicles.length === 0 || !rides) return null;"));
  assert.ok(!/font-(bold|semibold|medium)|<strong|<b>/.test(src), "a model value is never bold");
  assert.ok((src.match(/<span className=\{tag\}>model<\/span>/g) ?? []).length >= 5 && src.includes("<span className={tag}>estimate</span>"));
  // Terms a reader may not know open a glossary entry.
  assert.ok(src.includes('<Term term="unit_economics">') && src.includes("<Term term={line.term}>") && LINES.find((l) => l.key === "remoteAssistance")?.term === "remote_assist");
  assert.ok(src.includes("{COPY.notProfit}") && !src.includes("COPY.credit") && src.includes('target="_blank"'));
  const page = readFileSync("app/(public)/waymo/financials/page.tsx", "utf8");
  assert.ok(page.includes("{showUnit && (") && page.includes('href="#unit-economics"') && page.includes("<UnitEconomics vehicles={unitCars} rides={unitStart} />"));
  assert.ok(page.indexOf("<Utilization ") < page.indexOf("<UnitEconomics ") && page.indexOf("<UnitEconomics ") < page.indexOf("<MilesSplit "));
  // A model is never in a data file, on the scoreboard or in a ranking.
  assert.ok(!/MACHINE_FILES[^;]*unit/.test(readFileSync("lib/site-map.ts", "utf8")));
  for (const f of ["lib/scoreboard.ts", "lib/changelog.ts", "components/scoreboard/Scoreboard.tsx"]) assert.ok(!readFileSync(f, "utf8").includes("unit-economics"), f);
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nall unit economics tests passed");
