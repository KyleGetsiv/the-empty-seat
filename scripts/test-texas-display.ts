// The Texas DMV authorized-vehicle count on the pages: the scoreboard cell,
// the data files, the operator pages and the fleet comparison. No database.
// Run: npx tsx scripts/test-texas-display.ts
// Plan: plans/lane-36-texas-dmv.md (part 36b).

import { strict as assert } from "assert";
import { PAGE_COPY } from "@/lib/page-copy";
import { readFileSync } from "fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TexasAuthorizedLine, TexasAuthorizedMatrix, TexasAuthorizedSeries } from "@/components/regulators/TexasAuthorized";
import { CellBody } from "@/components/scoreboard/Scoreboard";
import { PartialLine } from "@/components/scoreboard/PartialLine";
import { TooltipProvider } from "@/components/ui/Tooltip";
import { checkPage, dataFileFindings, unsourcedFigures, visibleText } from "@/lib/checks/live-site";
import { TX_EXPORT_SCOPE, scoreboardExportRows, toCsv, toExportDocument } from "@/lib/data-export";
import { buildScoreboard } from "@/lib/scoreboard";
import { figuresForProgram, partialLines, programsToScoreboardInput, type MetricForScoreboard, type ProgramForScoreboard } from "@/lib/scoreboard-data";
import { TX_METRIC } from "@/lib/scrapers/txdmv";
import { llmsText } from "@/lib/site-map";
import { TX_EXPLAIN, TX_MATRIX_DATES, changeText, isTexasRow, texasLatest, texasMatrix, texasSeries, type TexasCompanyRow } from "@/lib/texas-authorized";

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

const REPORT = (d: string) => `https://www.txdmv.gov/sites/default/files/body-files/AV_Program_Report_${d}.pdf`;
const tx = (over: Partial<MetricForScoreboard> = {}): MetricForScoreboard => ({
  metric: TX_METRIC,
  value: 2295,
  as_of: "2026-12-14",
  source_tier: "regulatory",
  scope: "Texas",
  notes: "Vehicles authorized under the Texas program. Not vehicles in service, and not a fleet size.",
  source_url: REPORT("12142026"),
  ...over,
});
const TESLA_TX = [tx({ value: 1080, as_of: "2026-10-29", source_url: REPORT("10292026") }), tx({ value: 1306, as_of: "2026-11-16", source_url: REPORT("11162026") }), tx({ value: 1306, as_of: "2026-12-01", source_url: REPORT("12012026") }), tx()];
const PRESS = { metric: "fleet_size_partial", value: 300, as_of: "2026-10-10", source_tier: "press_reported", scope: "Cybercabs in Austin", notes: 'A floor: the source says "more than" or similar, so the true figure is higher.', source_url: "https://www.fool.com/investing/2026/10/15/x/" };
const WAYMO_FLEET = { metric: "fleet_size", value: 3067, as_of: "2026-12-01", source_tier: "company_disclosed", scope: "worldwide", notes: null, source_url: "https://waymo.test/fleet" };
const program = (slug: string, name: string, metrics: MetricForScoreboard[]): ProgramForScoreboard => ({ slug, display_name: name, snapshot: null, metrics });
const PROGRAMS = [
  program("tesla-robotaxi", "Tesla Robotaxi", [...TESLA_TX, PRESS]),
  program("waymo-one", "Waymo One", [WAYMO_FLEET, tx({ value: 1535 })]),
  program("zoox", "Zoox", [tx({ value: 85 })]),
  program("apollo-go", "Apollo Go", []),
  program("pony-ai", "Pony.ai", []),
  program("weride", "WeRide", []),
];
const input = programsToScoreboardInput(PROGRAMS);
const board = buildScoreboard(input.ranked);

test("1. only the regulator's own sourced Texas rows are used, by one rule everywhere", () => {
  assert.ok(isTexasRow(tx()));
  for (const bad of [tx({ metric: "fleet_size" }), tx({ source_tier: "press_reported" }), tx({ source_tier: "company_disclosed" }), tx({ scope: "worldwide" }), tx({ scope: "Austin" }), tx({ source_url: null }), tx({ source_url: "see the report" }), tx({ value: 0 }), tx({ value: Number.NaN }), tx({ as_of: "soon" })]) {
    assert.equal(isTexasRow(bad), false, JSON.stringify(bad));
  }
  assert.deepEqual(texasSeries([tx({ source_tier: "press_reported" }), PRESS, WAYMO_FLEET]), []);
  assert.equal(texasLatest([]), null);
});

test("2. one operator's reports are newest first, each with the change on the report before", () => {
  const series = texasSeries([...TESLA_TX].reverse());
  assert.deepEqual(series.map((p) => [p.asOf, p.value, p.previous]), [["2026-12-14", 2295, 1306], ["2026-12-01", 1306, 1306], ["2026-11-16", 1306, 1080], ["2026-10-29", 1080, null]]);
  assert.deepEqual(series.map(changeText), ["+989", "no change", "+226", "first report on file"]);
  assert.equal(changeText({ asOf: "2027-01-05", value: 2200, sourceUrl: REPORT("01052027"), previous: 2295 }), "-95");
  assert.equal(texasLatest(TESLA_TX)!.value, 2295);
  assert.equal(series[0].sourceUrl, REPORT("12142026"));
});

test("3. the count never fills, ranks, leads or counts toward a fleet cell", () => {
  const f = figuresForProgram(null, TESLA_TX);
  assert.equal(f.cells.fleet_size.value, null);
  assert.deepEqual(f.withheld, []);
  assert.deepEqual(partialLines(f.cells, TESLA_TX), {}, "it is not a partial figure either");
  const tesla = board.columns.find((c) => c.slug === "tesla-robotaxi")!;
  assert.equal(tesla.disclosedCount, 0);
  assert.equal(tesla.rowsLed, 0);
  const zoox = board.columns.find((c) => c.slug === "zoox")!;
  assert.equal(zoox.disclosedCount, 0);
  // Waymo's fleet cell is its own disclosed figure, untouched by the Texas row beside it.
  const fleet = board.rows.find((r) => r.measure === "fleet_size")!;
  assert.equal(fleet.cells.find((c) => c.slug === "waymo-one")!.cell.value, 3067);
  assert.deepEqual(fleet.leaders, ["waymo-one"]);
  // The newest count is carried for every ranked operator that has one.
  assert.deepEqual(Object.keys(input.authorized).sort(), ["tesla-robotaxi", "waymo-one", "zoox"]);
  assert.equal(input.authorized["tesla-robotaxi"].value, 2295);
  assert.equal(input.authorized["waymo-one"].value, 1535);
  // The press line is still there for Tesla, unchanged.
  assert.equal(input.partials["tesla-robotaxi"]?.fleet_size?.value, 300);
  // The shared read asks for the metric by name.
  assert.ok(readFileSync("lib/scoreboard-data.ts", "utf8").includes("...Object.values(PARTIAL_METRIC_FOR_MEASURE), TX_METRIC]"));
});

const cell = (below: Parameters<typeof createElement>[2] | null, value: number | null = null) =>
  renderToStaticMarkup(
    createElement(
      TooltipProvider,
      null,
      createElement(CellBody, {
        cell: value === null ? { value: null, asOf: null, tier: null, sourceUrl: null } : { value, asOf: "2026-12-01", tier: "company_disclosed", sourceUrl: "https://waymo.test/fleet" },
        isLeader: false,
        stale: false,
        note: null,
        withheld: false,
        dateLabel: { prefix: "as of" },
        compact: true,
        below: below as never,
      }),
    ),
  );

test("4. under Tesla's empty fleet cell both lines show, each labeled, neither bold", () => {
  const both = createElement("span", { className: "flex flex-col gap-2" }, createElement(PartialLine, { line: input.partials["tesla-robotaxi"]!.fleet_size! }), createElement(TexasAuthorizedLine, { point: input.authorized["tesla-robotaxi"] }));
  const html = cell(both);
  const text = visibleText(html);
  assert.ok(text.includes("Not disclosed"));
  assert.ok(text.includes("300+ Cybercabs in Austin"));
  assert.ok(text.includes("press"));
  assert.ok(text.includes("2,295 authorized in Texas"));
  assert.ok(text.includes("Dec 2026") && text.includes("regulator"));
  assert.ok(text.indexOf("300+") < text.indexOf("2,295"), "the press line first, then the regulator's");
  // Its date is the link to the report.
  assert.ok(html.includes(`href="${REPORT("12142026")}"`));
  // Never the cell's figure: no serif figure styling on either number.
  assert.ok(!/font-serif[^"]*"[^>]*>\s*2,295/.test(html) && !/font-semibold[^"]*"[^>]*>\s*2,295/.test(html));
  // A table cell holding it passes the site's own "every figure has a source" rule.
  assert.deepEqual(unsourcedFigures("/", `<table><tr><td>${renderToStaticMarkup(createElement(TooltipProvider, null, createElement(TexasAuthorizedLine, { point: input.authorized["tesla-robotaxi"] })))}</td></tr></table>`, "cell"), []);
  // The wiring: both under an empty cell, nothing beside a real figure.
  const src = readFileSync("components/scoreboard/WhoIsAhead.tsx", "utf8");
  assert.ok(src.includes("for (const [slug, point] of Object.entries(input.authorized))"));
  assert.ok(/fleet_size: \(hasFigure: boolean\) =>\s*hasFigure \? null : \(/.test(src));
  assert.ok(src.includes("{partial && <PartialLine line={partial} />}") && src.includes("<TexasAuthorizedLine point={point} />"));
});

test("5. the data files carry it as its own row with its own status, for every operator that has one", () => {
  const sources = new Map([[REPORT("12142026"), { title: "Company and Vehicle Summary Report, data as of December 14, 2026", publisher: "Texas Department of Motor Vehicles" }]]);
  const rows = scoreboardExportRows(input, board, "2026-12-27", sources);
  const authorized = rows.filter((r) => r.status === "authorized");
  assert.deepEqual(authorized.map((r) => [r.operator_slug, r.value]).sort(), [["tesla-robotaxi", 2295], ["waymo-one", 1535], ["zoox", 85]]);
  for (const r of authorized) {
    assert.equal(r.measure, "fleet_size");
    assert.equal(r.scope, TX_EXPORT_SCOPE);
    assert.equal(r.source_tier, "regulator");
    assert.equal(r.date, "2026-12-14");
    assert.equal(r.date_meaning, "as of");
    assert.equal(r.leads_row, false);
    assert.equal(r.note, TX_EXPLAIN);
    assert.equal(r.source_publisher, "Texas Department of Motor Vehicles");
  }
  // Tesla: not disclosed, then the press part, then the authorized count. The blank row stays blank.
  const tesla = rows.filter((r) => r.operator_slug === "tesla-robotaxi" && r.measure === "fleet_size");
  assert.deepEqual(tesla.map((r) => [r.status, r.value]), [["not disclosed", null], ["partial", 300], ["authorized", 2295]]);
  // Waymo: its own figure still the figure, and still the leader.
  const waymo = rows.filter((r) => r.operator_slug === "waymo-one" && r.measure === "fleet_size");
  assert.deepEqual(waymo.map((r) => [r.status, r.value, r.leads_row]), [["figure", 3067, true], ["authorized", 1535, false]]);
  // Both files pass the site check, and the JSON says how to read the status.
  const doc = toExportDocument(input, board, rows, "2026-12-27T00:00:00.000Z", "https://example.test");
  assert.deepEqual(dataFileFindings("/data/scoreboard.csv", toCsv(rows)), []);
  assert.deepEqual(dataFileFindings("/data/scoreboard.json", JSON.stringify(doc)), []);
  assert.ok(doc.how_to_read.some((line: string) => line.includes('"authorized"') && line.includes("not a fleet size")));
  // An authorized row with no number or no source would fail the check like any figure.
  const csv = toCsv(rows);
  assert.ok(dataFileFindings("/data/scoreboard.csv", csv.replace(REPORT("12142026"), "")).length > 0);
  const page = readFileSync("components/data/DataPageBody.tsx", "utf8");
  // The "How to read a row" list was removed at the owner's instruction (2026-12-29, lane 70b). The caveat stays, as small print.
  assert.ok(page.includes("{PAGE_COPY.data.emptyNote}") && PAGE_COPY.data.emptyNote.includes("it is not a fleet size"));
});

test("6. an operator's page lists its reports, each date a link, with the caveat above the table", () => {
  const html = renderToStaticMarkup(createElement(TexasAuthorizedSeries, { name: "Tesla Robotaxi", series: texasSeries(TESLA_TX) }));
  const text = visibleText(html);
  assert.ok(text.includes("Authorized in Texas"));
  assert.ok(text.includes("It is not the number in service and not a fleet size."), "the caveat is present, so the order check below is not vacuous");
  assert.ok(text.indexOf("It is not the number in service and not a fleet size.") < text.indexOf("Vehicles authorized"));
  for (const want of ["Dec 14, 2026", "2,295", "+989", "Oct 29, 2026", "1,080", "first report on file", "no change"]) assert.ok(text.includes(want), want);
  for (const d of ["10292026", "11162026", "12012026", "12142026"]) assert.ok(html.includes(`href="${REPORT(d)}"`), d);
  assert.equal((html.match(/<tr /g) ?? []).length, 5);
  assert.deepEqual(unsourcedFigures("/operators/tesla-robotaxi", html, "row"), []);
  assert.ok(!html.includes("\u2014") && !/\b20\d{2}-\d{2}-\d{2}\b/.test(text));
  // No reports, no section.
  assert.equal(renderToStaticMarkup(createElement(TexasAuthorizedSeries, { name: "Pony.ai", series: [] })), "");
  // Both operator views render it from the rows they already read.
  for (const f of ["components/operators/OperatorProfileView.tsx", "components/deepdive/OperatorDeepDive.tsx"]) {
    assert.ok(readFileSync(f, "utf8").includes("<TexasAuthorizedSeries name={profile.name} series={texasSeries(profile.metrics)} />"), f);
  }
});

const company = (name: string, value: number, d: string, iso: string, over: Partial<TexasCompanyRow> = {}): TexasCompanyRow => ({ ...tx({ value, as_of: iso, source_url: REPORT(d) }), company: name, ...over });
const MATRIX_ROWS = [
  company("Tesla", 1080, "10292026", "2026-10-29"),
  company("Tesla", 1306, "11162026", "2026-11-16"),
  company("Tesla", 2295, "12142026", "2026-12-14"),
  company("Waymo", 1535, "12142026", "2026-12-14"),
  company("Waymo", 1490, "11162026", "2026-11-16"),
  company("Zoox", 85, "12142026", "2026-12-14"),
  company("Nuro", 47, "12142026", "2026-12-14"),
  // Not the regulator's, or not sourced: never in the table.
  company("Rumor Co", 9999, "12142026", "2026-12-14", { source_tier: "press_reported" }),
  company("Unsourced Co", 500, "12142026", "2026-12-14", { source_url: null }),
];

test("7. the fleet page compares companies across the newest reports, largest first", () => {
  const m = texasMatrix(MATRIX_ROWS)!;
  assert.deepEqual(m.dates.map((d) => d.asOf), ["2026-12-14", "2026-11-16", "2026-10-29"]);
  assert.deepEqual(m.companies.map((c) => c.name), ["Tesla", "Waymo", "Zoox", "Nuro"]);
  assert.deepEqual(m.companies[0].values, [2295, 1306, 1080]);
  assert.deepEqual(m.companies[1].values, [1535, 1490, null]);
  assert.deepEqual(m.companies[2].values, [85, null, null]);
  assert.equal(m.olderReports, 0);
  assert.equal(texasMatrix([]), null);
  assert.equal(texasMatrix([company("Rumor Co", 1, "12142026", "2026-12-14", { source_tier: "press_reported" })]), null);
  // More reports than columns: the newest are shown and the rest are counted.
  const many = Array.from({ length: TX_MATRIX_DATES + 3 }, (_, i) => company("Tesla", 1000 + i, `010${i}2027`, `2027-01-${String(i + 1).padStart(2, "0")}`));
  const capped = texasMatrix(many)!;
  assert.equal(capped.dates.length, TX_MATRIX_DATES);
  assert.equal(capped.dates[0].asOf, `2027-01-0${TX_MATRIX_DATES + 3}`);
  assert.equal(capped.olderReports, 3);
});

test("8. the comparison renders with every number linked, the caveat, and no claim of a fleet", () => {
  const html = renderToStaticMarkup(createElement(TexasAuthorizedMatrix, { matrix: texasMatrix(MATRIX_ROWS) }));
  const text = visibleText(html);
  assert.ok(text.includes("Authorized in Texas, by company"));
  assert.ok(text.includes("It is not the number in service and not a fleet size."));
  assert.ok(text.includes("are not ranked"));
  assert.ok(text.includes("not listed") && text.includes("not that its count was zero"));
  assert.ok(!text.includes("Rumor Co") && !text.includes("9,999") && !text.includes("Unsourced Co"));
  // "Every figure has a source" holds row by row, the rule the live check applies to /fleet.
  assert.deepEqual(unsourcedFigures("/fleet", html, "row"), []);
  assert.deepEqual(checkPage("/fleet", 200, `<main>${html}</main>`).filter((f) => f.kind === "error"), []);
  // A number without its link would fail that rule (the check is not vacuous).
  assert.ok(unsourcedFigures("/fleet", html.replace(/<a href="[^"]*"[^>]*>(\d[\d,]*)<\/a>/g, "$1"), "row").length > 0);
  assert.ok(html.includes(`href="${REPORT("11162026")}"`));
  assert.ok(html.includes("<WideTable") === false && html.includes('role="region"'), "inside the scrolling region");
  assert.equal(renderToStaticMarkup(createElement(TexasAuthorizedMatrix, { matrix: null })), "");
  assert.ok(!html.includes("\u2014") && !/\b20\d{2}-\d{2}-\d{2}\b/.test(text));
  const fleet = readFileSync("components/fleet/FleetView.tsx", "utf8");
  assert.ok(fleet.includes("<TexasAuthorizedMatrix matrix={texas} />"));
  // The page's introduction must not say regulator counts are absent while one sits below it
  // (found on the live page, 2026-12-27), and it points to the section by its anchor.
  assert.ok(!fleet.includes("Regulator registrations are not shown yet"));
  assert.ok(fleet.includes('href="#texas-compare"') && html.includes('aria-labelledby="texas-compare"') && html.includes('id="texas-compare"'));
  assert.ok(fleet.includes("it is not a fleet size and is not part of this table"));
  assert.ok(readFileSync("app/(public)/fleet/page.tsx", "utf8").includes("getTexasMatrix()"));
});

test("9. every form of the figure says authorized, and llms.txt tells a model how to read it", () => {
  assert.ok(TX_EXPLAIN.includes("authorized") && TX_EXPLAIN.includes("not the number in service") && TX_EXPLAIN.includes("not a fleet size"));
  assert.ok(!TX_EXPLAIN.includes("\u2014"));
  const component = readFileSync("components/regulators/TexasAuthorized.tsx", "utf8");
  assert.equal((component.match(/\{TX_EXPLAIN\}/g) ?? []).length, 3, "the caveat is on the line, the series and the comparison");
  assert.ok(!/fleet of|its fleet|fleet size of/i.test(component));
  assert.ok(llmsText("https://example.test", []).includes("Authorized in Texas"));
  // The database read applies no filter of its own beyond the metric: the page rule does the rest.
  const data = readFileSync("lib/texas-authorized-data.ts", "utf8");
  assert.ok(data.includes('.eq("metric", TX_METRIC)') && data.includes("return texasMatrix(rows);"));
});

if (failures > 0) {
  console.error(`\n${failures} failed`);
  process.exit(1);
}
console.log("\nall Texas display tests passed");
