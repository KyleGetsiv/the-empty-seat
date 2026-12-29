// scripts/test-cpuc-parser.ts
// Fixture-based tests for the CPUC scraper's parsing and calendar logic.
// No test framework (per testing expectations: lightweight, fixture-driven,
// no live network in CI). The fixture is the real Driverless AV_Month CSV
// from CPUC's Q1 2026 Waymo deployment report.
//
// Exercises the full zip path: the fixture CSV is zipped in-memory with the
// same directory layout CPUC uses, then run through extractFromZip,
// parseMonthCsv, and aggregateQuarter.
//
// Run with: npx tsx scripts/test-cpuc-parser.ts

import { readFileSync } from "fs";
import { resolve } from "path";
import { strict as assert } from "assert";
import { zipSync, strToU8 } from "fflate";
import {
  parseCsvLine,
  parseMonthCsv,
  aggregateQuarter,
  extractFromZip,
  deploymentZipUrl,
  splitColumns,
  sameSplit,
  needsSplit,
  keepStoredSplit,
  SPLIT_COLUMNS,
  SPLIT_KEYS,
} from "@/lib/scrapers/cpuc";
import {
  filingDeadline,
  isOverdue,
  expectedQuarters,
  quarterDateRange,
  quarterLabel,
  parseQuarterLabel,
  nextQuarter,
  filingDeadlineLabel,
} from "@/lib/cpuc-calendar";

let failures = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${name}`);
    console.error(`      ${err instanceof Error ? err.message : err}`);
  }
}

const fixtureCsv = readFileSync(
  resolve(process.cwd(), "lib/scrapers/__fixtures__/cpuc-av-month-driverless-2026q1.csv"),
  "utf8"
);

const zooxQ2Csv = readFileSync(
  resolve(process.cwd(), "lib/scrapers/__fixtures__/cpuc-pilot-zoox-driverless-month-level-2026q2.csv"),
  "utf8"
);

// Known-correct totals for the fixture (hand-checked against the raw CSV).
const Q1_2026_TRIPS = 1_322_645 + 1_220_222 + 1_363_067; // 3,905,934
const Q1_2026_VMT = 9_092_739.36 + 8_191_719.64 + 9_105_108.29; // 26,389,567.29

test("parseCsvLine handles quoted thousands separators", () => {
  const cells = parseCsvLine('PSG0038152,2026,1,"1,322,645","414,292",0');
  assert.deepEqual(cells, ["PSG0038152", "2026", "1", "1,322,645", "414,292", "0"]);
});

test("parseCsvLine handles escaped quotes", () => {
  assert.deepEqual(parseCsvLine('a,"b""c",d'), ["a", 'b"c', "d"]);
});

test("parseMonthCsv parses the real Q1 2026 fixture", () => {
  const rows = parseMonthCsv(fixtureCsv);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].year, 2026);
  assert.equal(rows[0].month, 1);
  assert.equal(rows[0].totalTrips, 1_322_645);
  assert.ok(Math.abs(rows[2].totalVmtZev - 9_105_108.29) < 0.01);
});

test("parseMonthCsv is column-order independent", () => {
  const reordered =
    "Month,TotalVMTZEV,Year,TotalTrips\n" + '2,"100.50",2026,"1,000"\n';
  const rows = parseMonthCsv(reordered);
  assert.equal(rows[0].month, 2);
  assert.equal(rows[0].totalTrips, 1000);
  assert.ok(Math.abs(rows[0].totalVmtZev - 100.5) < 0.001);
});

test("aggregateQuarter sums Q1 2026 correctly", () => {
  const totals = aggregateQuarter(parseMonthCsv(fixtureCsv), { year: 2026, q: 1 });
  assert.equal(totals.monthsFound, 3);
  assert.equal(totals.totalTrips, Q1_2026_TRIPS);
  assert.ok(Math.abs(totals.totalVmtZev - Q1_2026_VMT) < 0.01);
});

test("aggregateQuarter reports partial filings", () => {
  const twoMonths = parseMonthCsv(fixtureCsv).slice(0, 2);
  const totals = aggregateQuarter(twoMonths, { year: 2026, q: 1 });
  assert.equal(totals.monthsFound, 2);
});

test("aggregateQuarter excludes other quarters and years", () => {
  const totals = aggregateQuarter(parseMonthCsv(fixtureCsv), { year: 2026, q: 2 });
  assert.equal(totals.monthsFound, 0);
  assert.equal(totals.totalTrips, 0);
});

// --- the mileage split (lane 50c) ---------------------------------------------

test("parseMonthCsv keeps the mileage split from the real Q1 2026 fixture", () => {
  const rows = parseMonthCsv(fixtureCsv);
  assert.equal(rows[0].vmtPeriod1, 2_893_676.94);
  assert.equal(rows[0].vmtPeriod2, 1_194_296.95);
  assert.equal(rows[0].vmtPeriod3, 5_004_765.46);
  assert.equal(rows[0].passengersCarried, 1_657_530);
  assert.equal(rows[0].passengerMiles, 6_087_179.23);
  // In every month the three periods are the filed total, taken apart.
  for (const r of rows) assert.ok(Math.abs((r.vmtPeriod1 as number) + (r.vmtPeriod2 as number) + (r.vmtPeriod3 as number) - r.totalVmtZev) < 0.02, `month ${r.month}`);
});

test("aggregateQuarter sums the split, and the quarter's periods sum to its total", () => {
  const t = aggregateQuarter(parseMonthCsv(fixtureCsv), { year: 2026, q: 1 });
  assert.ok(Math.abs((t.vmtPeriod1 as number) - 7_598_817.87) < 0.01);
  assert.ok(Math.abs((t.vmtPeriod2 as number) - 3_765_605.39) < 0.01);
  assert.ok(Math.abs((t.vmtPeriod3 as number) - 15_025_144.01) < 0.01);
  assert.equal(t.passengersCarried, 4_905_478);
  assert.ok(Math.abs((t.passengerMiles as number) - 18_299_750.67) < 0.01);
  assert.ok(Math.abs((t.vmtPeriod1 as number) + (t.vmtPeriod2 as number) + (t.vmtPeriod3 as number) - t.totalVmtZev) < 0.05);
  const cols = splitColumns(t);
  assert.deepEqual(cols, { trips_total: Q1_2026_TRIPS, vmt_period_1: 7_598_817.87, vmt_period_2: 3_765_605.39, vmt_period_3: 15_025_144.01, passengers_carried: 4_905_478, passenger_miles: 18_299_750.67 });
  assert.deepEqual(Object.keys(cols), [...SPLIT_COLUMNS]);
});

test("a split column that is missing, blank or redacted is not on file, never zero", () => {
  // The older four-column shape: trips and total miles parse, the split is null.
  const bare = parseMonthCsv("TCPID,Year,Month,TotalTrips,TotalVMTZEV\nN,2026,1,100,10\nN,2026,2,200,20\nN,2026,3,300,30\n");
  for (const k of SPLIT_KEYS) assert.equal(bare[0][k], null, k);
  const bareTotals = aggregateQuarter(bare, { year: 2026, q: 1 });
  assert.equal(bareTotals.totalTrips, 600);
  assert.deepEqual(splitColumns(bareTotals), { trips_total: 600, vmt_period_1: null, vmt_period_2: null, vmt_period_3: null, passengers_carried: null, passenger_miles: null });
  // One month redacted: that figure is not the quarter's. The others still are.
  const head = "Year,Month,TotalTrips,TotalVMTPeriod1,TotalVMTPeriod2,TotalVMTPeriod3,TotalVMTZEV,TotalPassengersCarried,TotalPMT\n";
  const redacted = parseMonthCsv(head + "2026,1,10,1.5,2,3,6.5,12,40\n2026,2,10,REDACTED,2,3,6.5,,40\n2026,3,10,1.5,2,3,6.5,12,40\n");
  assert.equal(redacted[1].vmtPeriod1, null);
  assert.equal(redacted[1].passengersCarried, null);
  const t = aggregateQuarter(redacted, { year: 2026, q: 1 });
  assert.equal(t.vmtPeriod1, null);
  assert.equal(t.passengersCarried, null);
  assert.equal(t.vmtPeriod2, 6);
  assert.equal(t.vmtPeriod3, 9);
  assert.equal(t.passengerMiles, 120);
  // A zero is a filing; a negative or a word is not a number on file.
  const odd = parseMonthCsv(head + "2026,1,10,0,-4,n/a,6.5,1.5025144E7,40\n");
  assert.equal(odd[0].vmtPeriod1, 0);
  assert.equal(odd[0].vmtPeriod2, null);
  assert.equal(odd[0].vmtPeriod3, null);
  assert.equal(odd[0].passengersCarried, 15_025_144, "a workbook's exponent form is read");
  // A quarter with no rows has no split.
  assert.equal(aggregateQuarter(redacted, { year: 2026, q: 2 }).vmtPeriod2, null);
});

test("the real Zoox Q2 2026 file carries the split too", () => {
  const t = aggregateQuarter(parseMonthCsv(zooxQ2Csv), { year: 2026, q: 2 });
  assert.equal(t.monthsFound, 3);
  assert.ok(Math.abs((t.vmtPeriod1 as number) - 55_006.52) < 0.01);
  assert.ok(Math.abs((t.vmtPeriod2 as number) - 47_197.99) < 0.01);
  assert.ok(Math.abs((t.vmtPeriod3 as number) - 78_749.53) < 0.01);
  assert.equal(t.passengersCarried, 43_177);
  assert.ok(Math.abs((t.vmtPeriod1 as number) + (t.vmtPeriod2 as number) + (t.vmtPeriod3 as number) - t.totalVmtZev) < 0.05);
});

test("a stored quarter is refilled once: when its split is missing or differs, and not after", () => {
  const t = aggregateQuarter(parseMonthCsv(fixtureCsv), { year: 2026, q: 1 });
  const cols = splitColumns(t);
  // Written before lane 50c: all six null.
  const old = { trips_total: null, vmt_period_1: null, vmt_period_2: null, vmt_period_3: null, passengers_carried: null, passenger_miles: null };
  assert.equal(needsSplit(old), true);
  assert.equal(needsSplit({}), true);
  assert.equal(sameSplit(old, cols), false);
  // As Postgres hands numerics back: strings.
  const stored = Object.fromEntries(Object.entries(cols).map(([k, v]) => [k, v === null ? null : String(v)]));
  assert.equal(needsSplit(stored), false);
  assert.equal(sameSplit(stored, cols), true);
  assert.equal(sameSplit({ ...stored, vmt_period_2: "3765605.40" }, cols), false, "a restated cent is a change");
  // A figure the filing does not hold stays null and is not a reason to read again.
  const partial = { ...cols, passenger_miles: null };
  assert.equal(sameSplit({ ...stored, passenger_miles: null }, partial), true);
  assert.equal(sameSplit(stored, partial), false);
  assert.equal(needsSplit(undefined), false, "a quarter not on file is fetched for its own reason");
  const src = readFileSync(resolve(process.cwd(), "lib/scrapers/cpuc.ts"), "utf8");
  // Both skips honor it, both reads stop the run when they fail, and every write carries the split.
  assert.ok(src.includes("if (existing && !deepVerify && !isRecent && !needsSplit(existing)) continue;"));
  assert.ok(src.includes("if (allPresent && !deepVerify && !isRecent && !pilotNeedsSplit) continue;"));
  assert.ok(src.includes("if (existingError) throw new Error(") && src.includes("if (existingPilotError) throw new Error("));
  assert.equal((src.match(/\.\.\.split,\n\s+source_id: sourceId,/g) ?? []).length, 4, "two inserts and two updates");
});

test("a month with no readable trip count stops the quarter: an incomplete count is never stored as the quarter's", () => {
  // Codex review, pull request 159: 100, REDACTED, 100 summed to 200 trips, with three months of miles over it.
  const head = "Year,Month,TotalTrips,TotalVMTPeriod1,TotalVMTPeriod2,TotalVMTPeriod3,TotalVMTZEV,TotalPassengersCarried,TotalPMT\n";
  const rows = parseMonthCsv(head + "2026,1,100,1,2,3,6,120,40\n2026,2,REDACTED,1,2,3,6,120,40\n2026,3,100,1,2,3,6,120,40\n");
  assert.deepEqual(rows.map((r) => r.tripsFiled), [true, false, true]);
  const t = aggregateQuarter(rows, { year: 2026, q: 1 });
  assert.equal(t.monthsFound, 3);
  assert.equal(t.tripsComplete, false);
  const blank = aggregateQuarter(parseMonthCsv(head + "2026,1,100,1,2,3,6,120,40\n2026,2,,1,2,3,6,120,40\n2026,3,100,1,2,3,6,120,40\n"), { year: 2026, q: 1 });
  assert.equal(blank.tripsComplete, false);
  // The real filings are complete, a filed zero is a count, and an empty quarter is not complete.
  assert.equal(aggregateQuarter(parseMonthCsv(fixtureCsv), { year: 2026, q: 1 }).tripsComplete, true);
  assert.equal(aggregateQuarter(parseMonthCsv(zooxQ2Csv), { year: 2026, q: 2 }).tripsComplete, true);
  assert.equal(aggregateQuarter(parseMonthCsv(head + "2026,1,0,1,2,3,6,0,0\n2026,2,5,1,2,3,6,6,9\n2026,3,5,1,2,3,6,6,9\n"), { year: 2026, q: 1 }).tripsComplete, true);
  assert.equal(aggregateQuarter(rows, { year: 2026, q: 2 }).tripsComplete, false);
  // Both paths refuse such a quarter before anything is archived or written.
  const src = readFileSync(resolve(process.cwd(), "lib/scrapers/cpuc.ts"), "utf8");
  assert.equal((src.match(/if \(!totals\.tripsComplete\) \{\n\s+throw new Error\(/g) ?? []).length, 2);
  for (const guard of ["`${label}: a month's trip count is blank or not a number; skipping, nothing written`", "`${carrier.label} ${label}: a month's trip count is blank or not a number; skipping, nothing written`"]) {
    const at = src.indexOf(guard);
    assert.ok(at > 0, guard);
    const next = src.indexOf("const ridesPerWeek", at);
    assert.ok(next > at && !src.slice(at, next).includes(".insert(") && !src.slice(at, next).includes(".update(") && !src.slice(at, next).includes("archiveFiles("), "the guard comes before any write");
  }
});

test("a figure this read could not find never replaces one already on file", () => {
  const t = aggregateQuarter(parseMonthCsv(fixtureCsv), { year: 2026, q: 1 });
  const full = splitColumns(t);
  const stored = Object.fromEntries(Object.entries(full).map(([k, v]) => [k, String(v)]));
  // The same quarter read from a file whose split columns were renamed: trips still parse, the split does not.
  const renamed = splitColumns(aggregateQuarter(parseMonthCsv("Year,Month,TotalTrips,TotalVMTZEV,VMT_P1\n2026,1,1322645,1,5\n2026,2,1220222,1,5\n2026,3,1363067,1,5\n"), { year: 2026, q: 1 }));
  assert.equal(renamed.vmt_period_1, null);
  const { split, kept } = keepStoredSplit(stored, renamed);
  assert.deepEqual(split, full, "the stored figures stand");
  assert.deepEqual(kept, ["vmt_period_1", "vmt_period_2", "vmt_period_3", "passengers_carried", "passenger_miles"]);
  assert.equal(sameSplit(stored, split), true, "and the row is not rewritten for it");
  // A restated figure does replace the stored one; a figure never on file stays null.
  const restated = { ...full, vmt_period_3: 15_000_000 };
  assert.deepEqual(keepStoredSplit(stored, restated), { split: restated, kept: [] });
  assert.deepEqual(keepStoredSplit({ trips_total: null }, renamed), { split: renamed, kept: [] });
  const src = readFileSync(resolve(process.cwd(), "lib/scrapers/cpuc.ts"), "utf8");
  assert.equal((src.match(/existing \? keepStoredSplit\(existing, read\)/g) ?? []).length, 2, "the deployment and the pilot update paths");
});

test("extractFromZip finds the Driverless month CSV in CPUC's layout", () => {
  const zip = zipSync({
    "Waymo Deployment 2026Q1/Driverless/PSG0038152_2026_05_AV_Month_Part0-Deployment-Public.csv":
      strToU8(fixtureCsv),
    "Waymo Deployment 2026Q1/Drivered/PSG0038152_2026_05_AV_Month_Part0.csv":
      strToU8("TCPID,Year,Month,TotalTrips,TotalVMTZEV\n"),
    "Waymo Deployment 2026Q1/Driverless/PSG0038152_2026_05_AV_Incidents_Complaints_Part0.csv":
      strToU8("a,b\n1,2\n"),
  });
  const { monthCsv, archivable } = extractFromZip(zip);
  const totals = aggregateQuarter(parseMonthCsv(monthCsv), { year: 2026, q: 1 });
  assert.equal(totals.totalTrips, Q1_2026_TRIPS);
  assert.equal(archivable.length, 3);
});

test("extractFromZip throws when no Driverless month CSV exists", () => {
  const zip = zipSync({ "whatever/readme.csv": strToU8("a\n1\n") });
  assert.throws(() => extractFromZip(zip), /No Driverless AV_Month CSV/);
});

test("filing deadlines follow the CPUC calendar", () => {
  assert.equal(filingDeadline({ year: 2026, q: 1 }).toISOString().slice(0, 10), "2026-05-01");
  assert.equal(filingDeadline({ year: 2026, q: 2 }).toISOString().slice(0, 10), "2026-08-01");
  assert.equal(filingDeadline({ year: 2026, q: 3 }).toISOString().slice(0, 10), "2026-11-01");
  assert.equal(filingDeadline({ year: 2026, q: 4 }).toISOString().slice(0, 10), "2027-02-01");
});

test("overdue logic respects the grace period", () => {
  const q2 = { year: 2026, q: 2 as const };
  // Aug 15, 2026: two weeks past the Aug 1 deadline, inside 42-day grace.
  assert.equal(isOverdue(q2, new Date("2026-08-15T00:00:00Z")), false);
  // Sep 20, 2026: past deadline plus grace.
  assert.equal(isOverdue(q2, new Date("2026-09-20T00:00:00Z")), true);
});

test("expectedQuarters spans pattern start through the current deadline", () => {
  const qs = expectedQuarters(new Date("2026-08-15T00:00:00Z"));
  const labels = qs.map(quarterLabel);
  assert.deepEqual(labels, ["Q2 2025", "Q3 2025", "Q4 2025", "Q1 2026", "Q2 2026"]);
});

test("quarter date ranges are correct across year boundaries", () => {
  assert.deepEqual(quarterDateRange({ year: 2025, q: 4 }), {
    period_start: "2025-10-01",
    period_end: "2025-12-31",
  });
  assert.deepEqual(quarterDateRange({ year: 2026, q: 1 }), {
    period_start: "2026-01-01",
    period_end: "2026-03-31",
  });
});

test("zip URLs follow the stable pattern", () => {
  assert.ok(
    deploymentZipUrl({ year: 2026, q: 1 }).endsWith("/waymo-deployment-2026q1.zip")
  );
});

test("quarter label round-trips and advances", () => {
  const qt = parseQuarterLabel("Q4 2025");
  assert.ok(qt);
  assert.deepEqual(nextQuarter(qt!), { year: 2026, q: 1 });
  assert.equal(quarterLabel(nextQuarter(qt!)), "Q1 2026");
  assert.equal(parseQuarterLabel("garbage"), null);
  assert.equal(filingDeadlineLabel({ year: 2026, q: 2 }), "August 1, 2026");
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed`);
  process.exit(1);
}
console.log("\nAll tests passed");

// ---------------------------------------------------------------------------
// Module 3.4: pilot-program xlsx path. Builds a minimal xlsx in memory with
// the same structure Zoox files (workbook.xml with named sheets, rels,
// sharedStrings, a Month-Level sheet with the CPUC template columns), then
// runs it through readXlsxSheet and extractPilotMonthCsv. Values are Zoox's
// real Q1 2026 driverless month-level figures.
// ---------------------------------------------------------------------------

import { zipSync as zipSync2, strToU8 as s2u } from "fflate";
import { readXlsxSheet, rowsToCsv } from "@/lib/scrapers/cpuc-xlsx";
import { extractPilotMonthCsv, PILOT_CARRIERS, type ExtractedZip } from "@/lib/scrapers/cpuc";

// extractPilotMonthCsv returns the extraction or the reason there is none
// (fix(2.2)); tests that expect an extraction narrow with this.
function extracted(out: ReturnType<typeof extractPilotMonthCsv>): ExtractedZip {
  if ("miss" in out) throw new Error(`expected extraction, got miss: ${out.miss}`);
  return out;
}

function buildXlsx(): Uint8Array {
  const header = ["TCPID","Year","Month","TotalTrips","TotalWaiting","TotalVMTPeriod1","TotalVMTPeriod2","TotalVMTPeriod3","TotalVMTZEV","TotalPassengersCarried","TotalPMT"];
  const shared = ["Cover", ...header, "0038380-P"];
  const sIdx = (v: string) => shared.indexOf(v);
  const cols = "ABCDEFGHIJK";
  const rowsData: (string | number)[][] = [
    header,
    ["0038380-P", 2026, 1, 5219, 89.33, 19492.63, 4108.11, 8396.2, 31996.94, 6304, 10075.03],
    ["0038380-P", 2026, 2, 7164, 117.78, 21179.29, 5453.89, 11533.02, 38162.55, 8482, 13511.97],
    ["0038380-P", 2026, 3, 10685, 245.06, 25296.47, 8515.89, 17325.36, 51137.72, 12731, 20407.4],
  ];
  const sheetRows = rowsData
    .map((r, ri) => {
      const cells = r
        .map((v, ci) => {
          const ref = `${cols[ci]}${ri + 1}`;
          if (typeof v === "string") return `<c r="${ref}" t="s"><v>${sIdx(v)}</v></c>`;
          return `<c r="${ref}"><v>${v}</v></c>`;
        })
        .join("");
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join("");
  const monthSheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`;
  const coverSheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`;
  const workbook = `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Cover" sheetId="1" r:id="rId5"/><sheet name="Trip-Level" sheetId="2" r:id="rId6"/><sheet name="Month-Level" sheetId="3" r:id="rId7"/></sheets></workbook>`;
  const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId5" Type="x" Target="worksheets/sheet1.xml"/><Relationship Id="rId6" Type="x" Target="worksheets/sheet2.xml"/><Relationship Id="rId7" Type="x" Target="worksheets/sheet3.xml"/></Relationships>`;
  const sst = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${shared.map((t) => `<si><t>${t}</t></si>`).join("")}</sst>`;
  return zipSync2({
    "xl/workbook.xml": s2u(workbook),
    "xl/_rels/workbook.xml.rels": s2u(rels),
    "xl/sharedStrings.xml": s2u(sst),
    "xl/worksheets/sheet1.xml": s2u(coverSheet),
    "xl/worksheets/sheet2.xml": s2u(coverSheet),
    "xl/worksheets/sheet3.xml": s2u(monthSheet),
  });
}

const ZOOX_Q1_TRIPS = 5219 + 7164 + 10685; // 23,068
const ZOOX_Q1_VMT = 31996.94 + 38162.55 + 51137.72; // 121,297.21

test("readXlsxSheet finds Month-Level by name and resolves shared strings", () => {
  const rows = readXlsxSheet(buildXlsx(), "Month-Level");
  assert.equal(rows[0][0], "TCPID");
  assert.equal(rows[0][3], "TotalTrips");
  assert.equal(rows[1][0], "0038380-P");
  assert.equal(rows[1][3], "5219");
  assert.equal(rows.length, 4);
});

test("readXlsxSheet errors clearly on a missing sheet", () => {
  assert.throws(() => readXlsxSheet(buildXlsx(), "Nope"), /not found; sheets: Cover, Trip-Level, Month-Level/);
});

test("xlsx month sheet round-trips through rowsToCsv and parseMonthCsv", () => {
  const csv = rowsToCsv(readXlsxSheet(buildXlsx(), "Month-Level"));
  const totals = aggregateQuarter(parseMonthCsv(csv), { year: 2026, q: 1 });
  assert.equal(totals.monthsFound, 3);
  assert.equal(totals.totalTrips, ZOOX_Q1_TRIPS);
  assert.ok(Math.abs(totals.totalVmtZev - ZOOX_Q1_VMT) < 0.01);
});

test("extractPilotMonthCsv reads Zoox xlsx from the pilot zip layout", () => {
  const zip = zipSync2({
    "AV Pilot 2026Q1/Zoox/(PUBLIC) 2026-05-01 Zoox Q1 2026 CPUC Quarterly Report - Data Tables Driverless.xlsx": buildXlsx(),
    "AV Pilot 2026Q1/Zoox/(PUBLIC) 2026-05-01 Zoox Q1 2026 CPUC Quarterly Report - Data Tables Drivered.xlsx": buildXlsx(),
    "AV Pilot 2026Q1/Zoox/2026-05-01 Zoox Q1 2026 CPUC Quarterly Report - Cover Letter.pdf": s2u("%PDF"),
    "AV Pilot 2026Q1/Waymo/Driverless Pilot/PSG0038152_2026_05_AV_Month_Part0.csv": s2u("TCPID,Year,Month,TotalTrips,TotalVMTZEV\nx,2026,1,1,1\n"),
  });
  const zoox = PILOT_CARRIERS.find((c) => c.folder === "Zoox")!;
  const out = extracted(extractPilotMonthCsv(zip, zoox));
  const totals = aggregateQuarter(parseMonthCsv(out.monthCsv), { year: 2026, q: 1 });
  assert.equal(totals.totalTrips, ZOOX_Q1_TRIPS);
  // PDFs excluded, extracted CSV always archived
  assert.ok(out.archivable.some((f) => f.name.endsWith("month-level-extracted.csv")));
  assert.ok(!out.archivable.some((f) => /\.pdf$/i.test(f.name)));
});

test("extractPilotMonthCsv prefers CSV template when a carrier files CSVs", () => {
  const csv = "TCPID,Year,Month,TotalTrips,TotalVMTZEV\nN,2026,4,100,10\nN,2026,5,200,20\nN,2026,6,300,30\n";
  const zip = zipSync2({
    "AV Pilot 2026Q2/Nuro/Driverless Pilot/TCP47827_2026_08_AV_Month_Part0.csv": s2u(csv),
  });
  const nuro = PILOT_CARRIERS.find((c) => c.folder === "Nuro")!;
  const out = extracted(extractPilotMonthCsv(zip, nuro));
  const totals = aggregateQuarter(parseMonthCsv(out.monthCsv), { year: 2026, q: 2 });
  assert.equal(totals.totalTrips, 600);
});

test("extractPilotMonthCsv reports no_folder when the carrier folder is absent", () => {
  const zip = zipSync2({ "AV Pilot 2026Q1/Zoox/x.pdf": s2u("%PDF") });
  const nuro = PILOT_CARRIERS.find((c) => c.folder === "Nuro")!;
  assert.deepEqual(extractPilotMonthCsv(zip, nuro), { miss: "no_folder" });
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed (pilot section)`);
  process.exit(1);
}
console.log("Pilot tests passed");

// ---------------------------------------------------------------------------
// fix(2.2): CPUC's renamed folders and files. The listings fixture holds the
// real file names from every zip CPUC has posted in the pattern era (names
// only), so the matcher is tested against each layout rather than one.
// ---------------------------------------------------------------------------

import {
  isMonthLevelFile,
  pickDeploymentMonthFile,
  pickPilotMonthFile,
  zipAvailability,
} from "@/lib/scrapers/cpuc";
import { classifyMissingQuarter } from "@/lib/cpuc-calendar";

const listings = JSON.parse(
  readFileSync(resolve(process.cwd(), "lib/scrapers/__fixtures__/cpuc-zip-listings.json"), "utf8")
).listings as Record<string, string[]>;
const base = (p: string | undefined) => p?.split("/").pop();

const EXPECTED_DEPLOYMENT: Record<string, string> = {
  "2025q2": "PSG0038152_2025_08_AV_ Month_Level-Deployment.csv",
  "2025q3": "PSG0038152_2025_11_AV_Month_Level-Deployment.csv",
  "2025q4": "PSG0038152_2026_02_AV_Month-Level_Part0-Deployment.csv",
  "2026q1": "PSG0038152_2026_05_AV_Month_Part0-Deployment.csv",
  "2026q2": "PSG0038152_2026_08_AV_Month_Part0-Deployment.csv",
};
for (const [q, expected] of Object.entries(EXPECTED_DEPLOYMENT)) {
  test(`pickDeploymentMonthFile finds the driverless month file in the real ${q} zip`, () => {
    const picked = pickDeploymentMonthFile(listings[q]);
    assert.equal(base(picked), expected);
    assert.match(picked!, /driverless/i);
  });
}

test("isMonthLevelFile rejects Monthly Tract in every spelling CPUC has used", () => {
  for (const n of [
    "PSG0038152_2025_08_AV_ Monthly Tract-Deployment-Public.csv",
    "PSG0038152_2026_02_AV_Monthly-Tract_Part0-Deployment-Public.csv",
    "PSG0038152_2026_05_AV_Monthly_Tract_Part0-Deployment-Public.csv",
    "Monthly_Tract.csv",
  ]) assert.equal(isMonthLevelFile(`x/Driverless/${n}`), false, n);
});

test("pickDeploymentMonthFile never takes the Drivered folder", () => {
  assert.equal(
    pickDeploymentMonthFile(["Waymo Deployment 2026Q1/Drivered/PSG0038152_2026_05_AV_Month_Part0.csv"]),
    undefined
  );
});

const Q2_2026_TRIPS = 1_416_158 + 1_454_991 + 1_348_926; // 4,220,075
const Q2_2026_VMT = 9_414_525.13 + 9_704_968.28 + 9_023_791.29; // 28,143,284.70

test("extractFromZip reads the real Q2 2026 deployment CSV in its renamed folder", () => {
  const csv = readFileSync(
    resolve(process.cwd(), "lib/scrapers/__fixtures__/cpuc-av-month-driverless-2026q2.csv"),
    "utf8"
  );
  const zip = zipSync({
    "Waymo Deployment 2026Q2/Driverless Deployment/PSG0038152_2026_08_AV_Month_Part0-Deployment.csv": strToU8(csv),
    "Waymo Deployment 2026Q2/Driverless Deployment/PSG0038152_2026_08_AV_Monthly_Tract_Part0-Deployment-Public.csv": strToU8("a\n1\n"),
  });
  const totals = aggregateQuarter(parseMonthCsv(extractFromZip(zip).monthCsv), { year: 2026, q: 2 });
  assert.equal(totals.monthsFound, 3);
  assert.equal(totals.totalTrips, Q2_2026_TRIPS);
  assert.ok(Math.abs(totals.totalVmtZev - Q2_2026_VMT) < 0.01);
});

test("pickPilotMonthFile: Zoox Q2 2026 switched to CSVs; the Driverless one is chosen", () => {
  const zoox = listings["pilot-2026q2"].filter((n) => n.includes("/Zoox/"));
  assert.deepEqual(pickPilotMonthFile(zoox), { kind: "csv", name: "AV Pilot 2026Q2/Zoox/Driverless/Month-Level.csv" });
});

test("pickPilotMonthFile: Zoox Q1 2026 still resolves to the Driverless xlsx", () => {
  const zoox = listings["pilot-2026q1"].filter((n) => n.includes("/Zoox/"));
  const pick = pickPilotMonthFile(zoox);
  assert.equal(pick?.kind, "xlsx");
  assert.match(pick!.name, /Data Tables Driverless\.xlsx$/);
});

test("pickPilotMonthFile: Nuro Q2 2026 is a Drivered, non-template filing and yields nothing", () => {
  const nuro = listings["pilot-2026q2"].filter((n) => n.includes("/Nuro/"));
  assert.ok(nuro.length > 0);
  assert.equal(pickPilotMonthFile(nuro), null);
});

test("the real Zoox Q2 2026 Month-Level.csv parses (float years, blank rows)", () => {
  const csv = readFileSync(
    resolve(process.cwd(), "lib/scrapers/__fixtures__/cpuc-pilot-zoox-driverless-month-level-2026q2.csv"),
    "utf8"
  );
  const totals = aggregateQuarter(parseMonthCsv(csv), { year: 2026, q: 2 });
  assert.equal(totals.monthsFound, 3);
  assert.equal(totals.totalTrips, 9922 + 12665 + 13097);
  assert.ok(Math.abs(totals.totalVmtZev - (47322.83 + 65708.4 + 67922.81)) < 0.01);
});

test("classifyMissingQuarter separates posted-but-not-ingested from not posted", () => {
  assert.equal(classifyMissingQuarter(200, false), "ingest_failing");
  assert.equal(classifyMissingQuarter(200, true), "ingest_failing");
  assert.equal(classifyMissingQuarter(404, false), "pending");
  assert.equal(classifyMissingQuarter(404, true), "overdue");
  assert.equal(classifyMissingQuarter(403, false), "unknown_pending");
  assert.equal(classifyMissingQuarter(null, true), "unknown_overdue");
});

test("zipAvailability: CPUC's 302 for an unposted quarter is absent, never served", () => {
  assert.equal(zipAvailability(200, "application/x-zip-compressed"), "served");
  assert.equal(zipAvailability(200, null), "served");
  assert.equal(zipAvailability(200, "text/html; charset=utf-8"), "absent");
  assert.equal(zipAvailability(302, "text/html"), "absent");
  assert.equal(zipAvailability(404, null), "absent");
  assert.deepEqual(zipAvailability(403, "text/html"), { status: 403 });
});

if (failures > 0) {
  console.error(`\n${failures} test(s) failed (fix(2.2) section)`);
  process.exit(1);
}
console.log("fix(2.2) tests passed");
