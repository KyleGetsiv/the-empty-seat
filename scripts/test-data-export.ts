// The data files: rows, CSV, JSON and the /data page. No database.
// Run: npx tsx scripts/test-data-export.ts
// Plan: plans/lane-38-data-download.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DataPageBody, FIELD_NOTES } from "@/components/data/DataPageBody";
import { checkPage, dataFileFindings, isDataFile, visibleText, warnings } from "@/lib/checks/live-site";
import { CSV_COLUMNS, LICENSE, datasetCitation, scoreboardExportRows, toCsv, toExportDocument, type ExportRow } from "@/lib/data-export";
import { MEASURES, buildScoreboard } from "@/lib/scoreboard";
import { asOfRange, programsToScoreboardInput, type MetricForScoreboard, type ProgramForScoreboard } from "@/lib/scoreboard-data";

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

const TODAY = "2026-12-27";
const ORIGIN = "https://example.test";
const FLOOR = 'A floor: the source says "more than" or similar, so the true figure is higher.';
const APPROX = "Approximate: the source rounds the figure.";

const metric = (over: Partial<MetricForScoreboard>): MetricForScoreboard => ({
  metric: "fleet_size",
  value: 1,
  as_of: "2026-12-01",
  source_tier: "company_disclosed",
  scope: "worldwide",
  source_url: "https://example.test/source",
  notes: null,
  ...over,
});

const program = (slug: string, name: string, metrics: MetricForScoreboard[], snapshot: ProgramForScoreboard["snapshot"] = null): ProgramForScoreboard => ({
  slug,
  display_name: name,
  snapshot,
  metrics,
});

const PROGRAMS: ProgramForScoreboard[] = [
  program("waymo-one", "Waymo One", [
    metric({ metric: "fleet_size", value: 7000, as_of: "2026-12-22", notes: FLOOR, source_url: "https://waymo.test/year" }),
    metric({ metric: "cities_count", value: 15, as_of: "2026-12-22", source_url: "https://waymo.test/year" }),
    metric({ metric: "autonomous_miles_cumulative", value: 200000000, as_of: "2026-08-01", notes: APPROX, source_url: "https://waymo.test/miles" }),
    metric({ metric: "weekly_rides", value: 925000, as_of: "2026-12-22", notes: 'Stated as "rides", treated as paid, in a week', source_url: "https://waymo.test/year" }),
  ]),
  program("tesla-robotaxi", "Tesla Robotaxi", [
    metric({ metric: "cities_count", value: 8, as_of: "2026-11-09", source_tier: "press_reported", source_url: "https://press.test/tesla" }),
    metric({ metric: "fleet_size_partial", value: 300, as_of: "2026-10-10", source_tier: "press_reported", scope: "Cybercabs in Austin", notes: FLOOR, source_url: "https://press.test/cybercab" }),
  ]),
  program(
    "zoox",
    "Zoox",
    [],
    // A snapshot with figures and no source: withheld, never shown.
    {
      snapshot_date: "2026-08-10",
      vehicle_count: 50,
      cities_serving_public: null,
      autonomous_miles_cumulative: null,
      weekly_rides: null,
      supervision: "driverless",
      disclosure_quality: "company_disclosed",
      source_url: null,
    },
  ),
  program("apollo-go", "Baidu Apollo Go", [
    metric({ metric: "autonomous_miles_cumulative", value: 150000000, as_of: "2026-08-18", scope: "China", source_url: "https://baidu.test/q2" }),
  ], {
    snapshot_date: "2026-08-18",
    vehicle_count: null,
    cities_serving_public: null,
    autonomous_miles_cumulative: null,
    weekly_rides: null,
    supervision: "safety_operator",
    disclosure_quality: "company_disclosed",
    source_url: "https://baidu.test/q2",
  }),
  program("pony-ai", "Pony.ai", [metric({ metric: "fleet_size", value: 2768, as_of: "2026-09-30", source_url: "https://pony.test/q3" })]),
  program("weride", "WeRide", []),
  program("motional", "Motional", []),
];

const input = programsToScoreboardInput(PROGRAMS);
const board = buildScoreboard(input.ranked);
const sources = new Map([["https://waymo.test/year", { title: "Year in review, 2026", publisher: "Waymo" }]]);
const rows = scoreboardExportRows(input, board, TODAY, sources);
const figureRows = rows.filter((r) => r.status !== "partial");
const find = (slug: string, measure: string, status?: string) =>
  rows.find((r) => r.operator_slug === slug && r.measure === measure && (status ? r.status === status : r.status !== "partial"))!;

// A small RFC 4180 reader, so the CSV is checked by parsing it back.
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(field);
      out.push(row);
      row = [];
      field = "";
      i++;
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    out.push(row);
  }
  return out;
}

test("1. six operators give 24 figure rows in the homepage's column and row order", () => {
  assert.equal(figureRows.length, 24);
  const expected = board.columns.flatMap((c) => MEASURES.map((m) => `${c.slug}:${m}`));
  assert.deepEqual(figureRows.map((r) => `${r.operator_slug}:${r.measure}`), expected);
  assert.equal(board.columns[0].slug, "waymo-one");
});

test("2. an undisclosed cell says so, with an empty value, in the CSV and the JSON", () => {
  const r = find("weride", "fleet_size");
  assert.equal(r.status, "not disclosed");
  assert.equal(r.value, null);
  const csv = parseCsv(toCsv(rows));
  const header = csv[0];
  const line = csv.find((l) => l[header.indexOf("operator_slug")] === "weride" && l[header.indexOf("measure")] === "fleet_size")!;
  assert.equal(line[header.indexOf("status")], "not disclosed");
  assert.equal(line[header.indexOf("value")], "");
  const doc = toExportDocument(input, board, rows, "2026-12-27T00:00:00.000Z", ORIGIN);
  const j = JSON.parse(JSON.stringify(doc)).rows.find((x: ExportRow) => x.operator_slug === "weride" && x.measure === "fleet_size");
  assert.equal(j.value, null);
  // No blank is ever written as zero, anywhere.
  for (const row of rows) if (row.status === "not disclosed" || row.status === "withheld") assert.equal(row.value, null);
  for (const l of csv.slice(1)) if (l[header.indexOf("status")] !== "figure" && l[header.indexOf("status")] !== "partial") assert.equal(l[header.indexOf("value")], "");
});

test("3. a figure on file without a source is withheld, with an empty value", () => {
  const r = find("zoox", "fleet_size");
  assert.equal(r.status, "withheld");
  assert.equal(r.value, null);
  assert.equal(r.source_url, null);
});

test("4. the bound comes from the reviewed note", () => {
  assert.equal(find("waymo-one", "fleet_size").bound, "floor");
  assert.equal(find("waymo-one", "driverless_miles").bound, "approximate");
  assert.equal(find("waymo-one", "cities_live").bound, "exact");
  assert.equal(find("weride", "fleet_size").bound, null);
});

test("5. a partial figure is its own row and never fills the figure's row", () => {
  const whole = find("tesla-robotaxi", "fleet_size");
  assert.equal(whole.status, "not disclosed");
  assert.equal(whole.value, null);
  const part = find("tesla-robotaxi", "fleet_size", "partial");
  assert.equal(part.value, 300);
  assert.equal(part.scope, "Cybercabs in Austin");
  assert.equal(part.bound, "floor");
  assert.equal(part.leads_row, false);
  // Straight after the row it sits under.
  assert.equal(rows.indexOf(part), rows.indexOf(whole) + 1);
});

test("6. the tier, the date's meaning, the scope and the supervision note are carried", () => {
  assert.equal(find("tesla-robotaxi", "cities_live").source_tier, "press");
  assert.equal(find("waymo-one", "fleet_size").source_tier, "company");
  assert.equal(find("waymo-one", "fleet_size").date_meaning, "as of");
  assert.equal(find("waymo-one", "fleet_size").source_title, "Year in review, 2026");
  assert.equal(find("waymo-one", "fleet_size").source_publisher, "Waymo");
  assert.equal(find("pony-ai", "fleet_size").source_title, null);
  const miles = find("apollo-go", "driverless_miles");
  assert.equal(miles.scope, "China");
  assert.equal(miles.supervision, "safety operator");
  assert.equal(find("waymo-one", "driverless_miles").supervision, null);
  assert.equal(find("waymo-one", "driverless_miles").older_than_100_days, true);
  assert.equal(find("waymo-one", "fleet_size").older_than_100_days, false);
});

test("7. the CSV parses back to the same rows, quotes and commas included", () => {
  const csv = parseCsv(toCsv(rows));
  assert.deepEqual(csv[0], [...CSV_COLUMNS]);
  assert.equal(csv.length, rows.length + 1);
  for (const [i, r] of rows.entries()) {
    const line = csv[i + 1];
    assert.equal(line.length, CSV_COLUMNS.length);
    for (const [k, c] of CSV_COLUMNS.entries()) {
      const v = r[c];
      assert.equal(line[k], v === null ? "" : String(v), `row ${i} column ${c}`);
    }
  }
  const noted = csv.find((l) => l[CSV_COLUMNS.indexOf("operator_slug")] === "waymo-one" && l[CSV_COLUMNS.indexOf("measure")] === "paid_rides")!;
  assert.equal(noted[CSV_COLUMNS.indexOf("note")], 'Stated as "rides", treated as paid, in a week');
});

test("7b. a note a spreadsheet would run as a formula is kept as text", () => {
  const risky: ExportRow = { ...find("waymo-one", "cities_live"), note: "=HYPERLINK(\"https://evil.test\")" };
  const line = parseCsv(toCsv([risky]))[1];
  assert.equal(line[CSV_COLUMNS.indexOf("note")], "'=HYPERLINK(\"https://evil.test\")");
  // A number is never prefixed.
  assert.equal(line[CSV_COLUMNS.indexOf("value")], "15");
});

test("8. every figure row equals the scoreboard's own cell", () => {
  const doc = toExportDocument(input, board, rows, "2026-12-27T00:00:00.000Z", ORIGIN);
  for (const row of board.rows) {
    for (const c of row.cells) {
      const r = doc.rows.find((x) => x.operator_slug === c.slug && x.measure === row.measure && x.status !== "partial")!;
      assert.equal(r.value, c.cell.value, `${c.slug}:${row.measure} value`);
      assert.equal(r.date, c.cell.asOf, `${c.slug}:${row.measure} date`);
      assert.equal(r.source_url, c.cell.sourceUrl, `${c.slug}:${row.measure} source`);
      assert.equal(r.leads_row, c.cell.value === null ? false : c.isLeader, `${c.slug}:${row.measure} leader`);
    }
  }
  assert.deepEqual(doc.operators.map((o) => o.slug), board.columns.map((c) => c.slug));
  assert.deepEqual(doc.not_ranked, [{ slug: "motional", name: "Motional" }]);
  assert.equal(doc.license.url, LICENSE.url);
  assert.equal(doc.methodology, `${ORIGIN}/methodology`);
});

test("9. the page names the license and both files, explains every column, and has no em dash", () => {
  const range = asOfRange(input.ranked);
  const citation = datasetCitation(range, ORIGIN);
  const html = renderToStaticMarkup(createElement(DataPageBody, { rows, range, citation, generatedAt: "2026-12-27T00:00:00.000Z" }));
  const text = visibleText(html);
  assert.ok(text.includes("CC BY 4.0"));
  assert.ok(html.includes('href="/data/scoreboard.csv"'));
  assert.ok(html.includes('href="/data/scoreboard.json"'));
  assert.ok(html.includes(LICENSE.url));
  for (const c of CSV_COLUMNS) {
    assert.ok(text.includes(c), `column ${c} is not explained`);
    assert.ok(FIELD_NOTES[c].length > 0);
  }
  assert.ok(text.includes(citation));
  assert.ok(citation.includes(`${ORIGIN}/data`));
  assert.ok(citation.includes("August 1, 2026 to December 22, 2026"));
  // The site check notes a raw date or an em dash on a page; this page has neither.
  assert.deepEqual(warnings("/data", html), []);
  assert.ok(!/\u2014/.test(html), "em dash on the page");
  assert.ok(!/\u2014/.test(JSON.stringify(toExportDocument(input, board, rows, "x", ORIGIN))), "em dash in the JSON");
});

test("10. the site check reads the files as files, and passes the real ones", () => {
  assert.ok(isDataFile("/data/scoreboard.csv"));
  assert.ok(isDataFile("/data/scoreboard.json"));
  assert.ok(!isDataFile("/data"));
  const doc = toExportDocument(input, board, rows, "2026-12-27T00:00:00.000Z", ORIGIN);
  assert.deepEqual(checkPage("/data/scoreboard.json", 200, JSON.stringify(doc)), []);
  assert.deepEqual(checkPage("/data/scoreboard.csv", 200, toCsv(rows)), []);
});

test("11. the site check fails a file that is empty, broken, or breaks the site's rules", () => {
  const kinds = (page: string, body: string) => dataFileFindings(page, body).map((f) => f.check);
  const doc = toExportDocument(input, board, rows, "2026-12-27T00:00:00.000Z", ORIGIN);
  const withRows = (change: (r: ExportRow[]) => void) => {
    const copy = JSON.parse(JSON.stringify(doc)) as typeof doc;
    change(copy.rows);
    return JSON.stringify(copy);
  };
  assert.deepEqual(kinds("/data/scoreboard.json", "{"), ["data file is not valid JSON"]);
  assert.deepEqual(kinds("/data/scoreboard.json", JSON.stringify({ ...doc, rows: [] })), ["data file is empty"]);
  assert.deepEqual(kinds("/data/scoreboard.csv", "operator,operator_slug,measure,status\r\n"), ["data file is empty"]);
  assert.deepEqual(kinds("/data/scoreboard.csv", "name,value\r\nx,1\r\n"), ["data file has no header row"]);
  assert.deepEqual(kinds("/data/scoreboard.csv", "<!DOCTYPE html><html><body>Application error</body></html>"), ["data file is an error page"]);
  // A blank written as zero is the one thing these files must never do.
  assert.deepEqual(kinds("/data/scoreboard.json", withRows((r) => { r.find((x) => x.status === "not disclosed")!.value = 0; })), ["a blank cell holds a number"]);
  assert.deepEqual(kinds("/data/scoreboard.json", withRows((r) => { r.find((x) => x.status === "figure")!.source_url = null; })), ["figure without a source link"]);
  assert.deepEqual(kinds("/data/scoreboard.json", withRows((r) => { r.find((x) => x.status === "figure")!.date = null; })), ["figure without a date"]);
  assert.deepEqual(checkPage("/data/scoreboard.json", 500, "").map((f) => f.check), ["page did not load"]);
});

test("11b. the same rules hold for the CSV, row by row", () => {
  const kinds = (body: string) => dataFileFindings("/data/scoreboard.csv", body).map((f) => f.check);
  const withRows = (change: (r: ExportRow[]) => void) => {
    const copy = JSON.parse(JSON.stringify(rows)) as ExportRow[];
    change(copy);
    return toCsv(copy);
  };
  assert.deepEqual(kinds(toCsv(rows)), []);
  assert.deepEqual(kinds(withRows((r) => { r.find((x) => x.status === "not disclosed")!.value = 0; })), ["a blank cell holds a number"]);
  assert.deepEqual(kinds(withRows((r) => { r.find((x) => x.status === "withheld")!.value = 50; })), ["a blank cell holds a number"]);
  assert.deepEqual(kinds(withRows((r) => { r.find((x) => x.status === "figure")!.source_url = null; })), ["figure without a source link"]);
  assert.deepEqual(kinds(withRows((r) => { r.find((x) => x.status === "partial")!.date = null; })), ["figure without a date"]);
  assert.deepEqual(kinds(withRows((r) => { r.find((x) => x.status === "figure")!.value = null; })), ["a figure row holds no number"]);
  assert.deepEqual(kinds(withRows((r) => { (r.find((x) => x.status === "not disclosed") as { status: string }).status = "estimated"; })), ["a row has an unknown status"]);
  // A note with a comma, a quote and a line break does not shift the columns.
  assert.deepEqual(kinds(withRows((r) => { r.find((x) => x.status === "figure")!.note = 'One, "two"\nthree'; })), []);
  // A row cut short is caught, not read as blanks.
  const cut = toCsv(rows).split("\r\n");
  cut[1] = cut[1].split(",").slice(0, 5).join(",");
  assert.deepEqual(kinds(cut.join("\r\n")), ["a row has the wrong number of fields"]);
  assert.deepEqual(kinds("operator,operator_slug,measure,measure_label\r\nWaymo One,waymo-one,fleet_size,Fleet size\r\n"), ["data file is missing a column"]);
});

test("12. an admin edit that refreshes the homepage refreshes the page and both files", () => {
  const src = readFileSync("lib/revalidate-figures.ts", "utf8");
  for (const path of ["/", "/data", "/data/scoreboard.csv", "/data/scoreboard.json"]) {
    assert.ok(src.includes(`revalidatePath("${path}")`), `${path} is not revalidated with the scoreboard`);
  }
  // The routes exist where the helper says they are, and refresh hourly like the homepage.
  for (const file of ["app/(public)/data/page.tsx", "app/(public)/data/scoreboard.csv/route.ts", "app/(public)/data/scoreboard.json/route.ts"]) {
    assert.ok(/export const revalidate = 3600;/.test(readFileSync(file, "utf8")), `${file} does not refresh hourly`);
  }
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall data export tests passed");
