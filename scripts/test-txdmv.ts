// The Texas DMV reader: finding reports, reading a PDF table, deciding what
// to write, and one whole run with fakes. No network, no database.
// Run: npx tsx scripts/test-txdmv.ts
// Plan: plans/lane-36-texas-dmv.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { JOB_EXPECTATIONS } from "@/lib/job-health";
import { pdfTextItems, type PdfTextItem } from "@/lib/scrapers/pdf-text";
import { TX_METRIC, TX_NOTE, TxReportError, companySlugFor, parseTxReport, planTxMetrics, reportLinks, reportTitle, type TxMetricRow } from "@/lib/scrapers/txdmv";
import { linksToRead, runTxdmvScrape, type TxDb, type TxDeps } from "@/lib/scrapers/txdmv-run";

let failures = 0;
const pending: Promise<void>[] = [];
function test(name: string, fn: () => void | Promise<void>) {
  const pass = () => console.log(`ok    ${name}`);
  const fail = (err: unknown) => {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  };
  try {
    const r = fn();
    if (r instanceof Promise) pending.push(r.then(pass, fail));
    else pass();
  } catch (err) {
    fail(err);
  }
}

// A minimal one-page PDF with text at given positions, so the reader is
// tested on real PDF bytes and not only on hand-made items.
function makePdf(items: { x: number; y: number; text: string }[]): Uint8Array {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const stream = items.map((i) => `BT /F1 9 Tf 1 0 0 1 ${i.x} ${i.y} Tm (${esc(i.text)}) Tj ET`).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}

// The report of December 14, 2026, as published: 18 companies, 4,678 vehicles.
// One name wraps onto two lines, with its count set between them.
const DEC_14: [string, number][] = [
  ["Aurora Operations Inc. dba Aurora", 91],
  ["Avride", 344],
  ["Bot Auto TX Inc.", 13],
  ["Fountainhead Logistics LLC dba Atlas Energy Solutions", 38],
  ["Gatik AI Incorporated", 64],
  ["International Transport Engineering LLC dba International|Transport Eng", 7],
  ["Kodiak Robotics Inc.", 36],
  ["May Mobility Inc.", 22],
  ["MOIA America", 12],
  ["Nuro Inc. dba Nuro", 47],
  ["PlusAI Inc.", 12],
  ["Stack Opco LLC", 31],
  ["Tesla Robotaxi, LLC dba Tesla Robotaxi, LLC", 2295],
  ["Torc Robotics Inc.", 32],
  ["Volvo Autonomous Solutions US, LLC", 1],
  ["Waabi Logistics Inc.", 13],
  ["Waymo LLC dba Waymo LLC", 1535],
  ["Zoox, Inc.", 85],
];

interface Layout {
  date?: string;
  rows?: [string, number][];
  totalCompanies?: string;
  totalVehicles?: string;
  splitLabels?: boolean;
}

function layout({ date = "12/14/2026", rows = DEC_14, totalCompanies, totalVehicles, splitLabels = false }: Layout = {}) {
  const items: { x: number; y: number; text: string }[] = [
    { x: 200, y: 720, text: "Motor Carrier Division" },
    { x: 205, y: 700, text: "Automated Motor Vehicle" },
    { x: 215, y: 685, text: "Authorization Program" },
    { x: 170, y: 660, text: "Company and Vehicle Summary Report" },
  ];
  if (splitLabels) items.push({ x: 60, y: 640, text: "Data as of:" }, { x: 118, y: 640, text: date });
  else items.push({ x: 60, y: 640, text: `Data as of: ${date}` });
  items.push({ x: 65, y: 625, text: "Company Name" }, { x: 405, y: 625, text: "Automated Motor Vehicles" });
  let y = 610;
  for (const [name, vehicles] of rows) {
    const text = vehicles.toLocaleString("en-US");
    const x = 476 - text.length * 2.5;
    const parts = name.split("|");
    if (parts.length === 2) {
      // A wrapped name: two lines, the count centered between them.
      items.push({ x: 65, y, text: parts[0] }, { x: 65, y: y - 11, text: parts[1] }, { x, y: y - 5.5, text });
      y -= 26;
    } else {
      items.push({ x: 65, y, text: name }, { x, y, text });
      y -= 15;
    }
  }
  const sum = rows.reduce((n, r) => n + r[1], 0);
  const tc = totalCompanies ?? String(rows.length);
  const tv = totalVehicles ?? sum.toLocaleString("en-US");
  if (splitLabels) items.push({ x: 60, y: y - 15, text: "Total Companies:" }, { x: 150, y: y - 15, text: tc }, { x: 60, y: y - 32, text: "Total Automated Vehicles:" }, { x: 200, y: y - 32, text: tv });
  else items.push({ x: 60, y: y - 15, text: `Total Companies: ${tc}` }, { x: 60, y: y - 32, text: `Total Automated Vehicles: ${tv}` });
  items.push({ x: 60, y: 60, text: "Source: TxDMV Texas Motor Carrier Credentialing System (TxMCCS)" });
  return items;
}
const asItems = (l: ReturnType<typeof layout>): PdfTextItem[] => l.map((i) => ({ page: 1, ...i }));
const flatName = (n: string) => n.replace("|", " ");

test("1. report links are found on the program page, oldest first, and only on the state's own site", () => {
  const html = `
    <a href="/sites/default/files/body-files/SB_2807_LE_Handout.pdf">reference handout</a>
    <a href="https://www.txdmv.gov/sites/default/files/body-files/AV_Program_Report_12142026.pdf">AV Authorizations December 14, 2026</a>
    <a href="/sites/default/files/body-files/AV_Program_Report_10292026.pdf">AV Authorizations October 29, 2026</a>
    <a href="/sites/default/files/body-files/AV_Program_Report_12142026.pdf">again</a>
    <a href="https://evil.test/AV_Program_Report_12152026.pdf">not the state</a>
    <a href="http://www.txdmv.gov/sites/default/files/body-files/AV_Program_Report_12162026.pdf">not https</a>
    <a href="/sites/default/files/body-files/AV_Program_Report_13402026.pdf">not a date</a>`;
  assert.deepEqual(reportLinks(html), [
    { url: "https://www.txdmv.gov/sites/default/files/body-files/AV_Program_Report_10292026.pdf", fileDate: "2026-10-29" },
    { url: "https://www.txdmv.gov/sites/default/files/body-files/AV_Program_Report_12142026.pdf", fileDate: "2026-12-14" },
  ]);
  assert.deepEqual(reportLinks("<p>No reports here.</p>"), []);
});

test("2. a real PDF's bytes become positioned text", async () => {
  const items = await pdfTextItems(makePdf(layout()));
  const tesla = items.find((i) => i.text.startsWith("Tesla Robotaxi"))!;
  assert.equal(tesla.page, 1);
  assert.equal(Math.round(tesla.x), 65);
  assert.ok(items.some((i) => i.text === "2,295" && Math.abs(i.y - tesla.y) < 1));
  assert.ok(items.some((i) => i.text === "Company Name"));
});

test("3. the December 14 report reads to 18 companies and 4,678 vehicles, from PDF bytes", async () => {
  const report = parseTxReport(await pdfTextItems(makePdf(layout())));
  assert.equal(report.asOf, "2026-12-14");
  assert.equal(report.totalCompanies, 18);
  assert.equal(report.totalVehicles, 4678);
  assert.deepEqual(report.rows, DEC_14.map(([company, vehicles]) => ({ company: flatName(company), vehicles })));
  assert.deepEqual(report.rows.find((r) => r.company.startsWith("Tesla")), { company: "Tesla Robotaxi, LLC dba Tesla Robotaxi, LLC", vehicles: 2295 });
});

test("4. a name wrapped onto two lines is one company with the count between its lines", () => {
  const report = parseTxReport(asItems(layout()));
  const wrapped = report.rows.find((r) => r.vehicles === 7)!;
  assert.equal(wrapped.company, "International Transport Engineering LLC dba International Transport Eng");
  // Its neighbors kept their own counts.
  assert.equal(report.rows.find((r) => r.company === "Gatik AI Incorporated")!.vehicles, 64);
  assert.equal(report.rows.find((r) => r.company === "Kodiak Robotics Inc.")!.vehicles, 36);
});

test("5. labels and values stored as separate pieces of text read the same", () => {
  const report = parseTxReport(asItems(layout({ splitLabels: true })));
  assert.equal(report.asOf, "2026-12-14");
  assert.equal(report.totalVehicles, 4678);
  assert.equal(parseTxReport(asItems(layout({ date: "1/5/2027" }))).asOf, "2027-01-05");
});

test("6. a report that does not add up is refused, with the reason", () => {
  const refuses = (l: ReturnType<typeof layout>, re: RegExp) => assert.throws(() => parseTxReport(asItems(l)), (e: unknown) => e instanceof TxReportError && re.test(e.message));
  // The printed totals disagree with the rows.
  refuses(layout({ totalVehicles: "4,679" }), /add up to 4678 vehicles; the report says 4679/);
  refuses(layout({ totalCompanies: "19" }), /read 18 companies; the report says 19/);
  // A row lost its count: 17 counts for 18 names, and the sum is short.
  const noCount = layout().filter((i) => i.text !== "344");
  refuses(noCount, /read 17 companies; the report says 18/);
  // A count that is not a number.
  refuses(layout().map((i) => (i.text === "344" ? { ...i, text: "n/a" } : i)), /not a count/);
  // Missing pieces.
  refuses(layout().filter((i) => !i.text.startsWith("Data as of")), /no "Data as of" date/);
  refuses(layout().filter((i) => i.text !== "Company Name"), /no table header/);
  refuses(layout().filter((i) => !i.text.startsWith("Total Automated")), /totals were not found/);
  refuses(layout({ rows: [] }), /no rows found/);
  // A count with no name beside it.
  refuses(layout().filter((i) => i.text !== "Avride"), /1 count\(s\) have no company name beside them/);
  assert.throws(() => parseTxReport([]), TxReportError);
});

test("7. a row's company is matched by a word only that company's name holds", () => {
  assert.equal(companySlugFor("Tesla Robotaxi, LLC dba Tesla Robotaxi, LLC"), "tesla");
  assert.equal(companySlugFor("Waymo LLC dba Waymo LLC"), "waymo");
  assert.equal(companySlugFor("Zoox, Inc."), "zoox");
  assert.equal(companySlugFor("Avride"), "avride");
  assert.equal(companySlugFor("May Mobility Inc."), "may-mobility");
  assert.equal(companySlugFor("Nuro Inc. dba Nuro"), "nuro");
  for (const trucking of ["Aurora Operations Inc. dba Aurora", "Kodiak Robotics Inc.", "Torc Robotics Inc.", "Volvo Autonomous Solutions US, LLC", "Waabi Logistics Inc.", "MOIA America"]) assert.equal(companySlugFor(trucking), null, trucking);
  // Tesla the carmaker under another name is not assumed to be the robotaxi program.
  assert.equal(companySlugFor("Tesla Motors TX"), null);
  // A name that would match two companies is not guessed at.
  assert.equal(companySlugFor("Waymo and Zoox Joint Venture LLC"), null);
});

const COMPANY_IDS = new Map([
  ["tesla", "id-tesla"],
  ["waymo", "id-waymo"],
  ["zoox", "id-zoox"],
  ["nuro", "id-nuro"],
]);

test("8. the plan writes a regulator figure per tracked company, as its own metric, never as fleet size", () => {
  const report = parseTxReport(asItems(layout()));
  const plan = planTxMetrics(report, COMPANY_IDS, "src-1");
  assert.deepEqual(plan.rows.map((r) => [r.company_id, r.value]).sort(), [["id-nuro", 47], ["id-tesla", 2295], ["id-waymo", 1535], ["id-zoox", 85]]);
  for (const r of plan.rows) {
    assert.equal(r.metric, "tx_authorized_vehicles");
    assert.notEqual(r.metric, "fleet_size");
    assert.equal(r.source_tier, "regulatory");
    assert.equal(r.scope, "Texas");
    assert.equal(r.as_of, "2026-12-14");
    assert.equal(r.source_id, "src-1");
    assert.equal(r.stated_by, "Texas Department of Motor Vehicles");
    assert.ok(r.notes.includes("not vehicles in service") && r.notes.includes("not a fleet size"));
  }
  assert.equal(TX_METRIC, "tx_authorized_vehicles");
  assert.ok(!TX_NOTE.includes("\u2014"));
  // Tracked by pattern, but this site has no company row for them.
  assert.deepEqual(plan.notOnFile.sort(), ["Avride (avride)", "May Mobility Inc. (may-mobility)"]);
  assert.equal(plan.untracked.length, 12);
  assert.deepEqual(plan.ambiguous, []);
  // Two rows for one company are never summed or picked between.
  const doubled = parseTxReport(asItems(layout({ rows: [...DEC_14, ["Waymo Texas Holdings LLC", 5]] })));
  const twice = planTxMetrics(doubled, COMPANY_IDS, "src-1");
  assert.ok(!twice.rows.some((r) => r.company_id === "id-waymo"));
  assert.equal(twice.ambiguous.length, 1);
  assert.ok(reportTitle("2026-12-14").endsWith("data as of December 14, 2026"));
});

const PAGE = (dates: string[]) => dates.map((d) => `<a href="/sites/default/files/body-files/AV_Program_Report_${d}.pdf">r</a>`).join("");
const URL_FOR = (d: string) => `https://www.txdmv.gov/sites/default/files/body-files/AV_Program_Report_${d}.pdf`;

function fakes(over: Partial<TxDeps> & { known?: string[]; stored?: Map<string, number> } = {}) {
  const written: TxMetricRow[] = [];
  const sources: string[] = [];
  const fetched: string[] = [];
  const stored = over.stored ?? new Map<string, number>();
  const db: TxDb = {
    companyIds: async () => COMPANY_IDS,
    knownSourceUrls: async () => new Set(over.known ?? []),
    ensureSource: async (url) => {
      sources.push(url);
      return `src:${url.slice(-12)}`;
    },
    upsertMetric: async (row) => {
      written.push(row);
      const key = `${row.company_id}:${row.as_of}`;
      const before = stored.get(key);
      stored.set(key, row.value);
      return before === undefined ? "inserted" : before === row.value ? "unchanged" : "updated";
    },
  };
  const deps: TxDeps = {
    fetchProgramPage: async () => ({ html: PAGE(["10292026", "12142026"]) }),
    fetchReport: async (url) => {
      fetched.push(url);
      return { bytes: makePdf(layout(url.includes("1029") ? { date: "10/29/2026", rows: DEC_14.map(([n, v]) => [n, n.startsWith("Tesla") ? 1080 : v]) } : {})) };
    },
    readPdf: pdfTextItems,
    db,
    dryRun: false,
    log: () => {},
    ...over,
  };
  return { deps, written, sources, fetched, stored };
}

test("9. a run reads every report not on file and writes each tracked company's figure", async () => {
  const f = fakes();
  const r = await runTxdmvScrape(f.deps);
  assert.deepEqual(r.errors, []);
  assert.equal(r.reportsListed, 2);
  assert.equal(r.reportsRead, 2);
  assert.equal(r.rowsRead, 36);
  assert.equal(r.rowsChanged, 8);
  assert.deepEqual(f.fetched, [URL_FOR("10292026"), URL_FOR("12142026")]);
  assert.equal(f.stored.get("id-tesla:2026-10-29"), 1080);
  assert.equal(f.stored.get("id-tesla:2026-12-14"), 2295);
  assert.equal(f.sources.length, 2);
});

test("10. reports already on file are skipped, except the newest, which is read again", async () => {
  assert.deepEqual(linksToRead([], new Set()), []);
  const stored = new Map([["id-tesla:2026-12-14", 2295], ["id-waymo:2026-12-14", 1535], ["id-zoox:2026-12-14", 85], ["id-nuro:2026-12-14", 47]]);
  const f = fakes({ known: [URL_FOR("10292026"), URL_FOR("12142026")], stored });
  const r = await runTxdmvScrape(f.deps);
  assert.deepEqual(f.fetched, [URL_FOR("12142026")]);
  assert.equal(r.reportsRead, 1);
  assert.equal(r.rowsChanged, 0, "an unchanged figure is not counted as a change");
  // A restated figure is.
  stored.set("id-tesla:2026-12-14", 2290);
  const again = await runTxdmvScrape(fakes({ known: [URL_FOR("10292026"), URL_FOR("12142026")], stored }).deps);
  assert.equal(again.rowsChanged, 1);
});

test("11. a dry run reads everything and writes nothing", async () => {
  const lines: string[] = [];
  const f = fakes({ dryRun: true, log: (l) => lines.push(l) });
  const r = await runTxdmvScrape(f.deps);
  assert.equal(r.reportsRead, 2);
  assert.equal(r.rowsPlanned, 8);
  assert.equal(r.rowsChanged, 0);
  assert.deepEqual(f.written, []);
  assert.deepEqual(f.sources, []);
  assert.ok(lines.some((l) => l.includes("2295") && l.includes("Tesla Robotaxi")));
  assert.ok(lines.some((l) => l.includes("no company row on this site") && l.includes("Avride")));
});

test("12. what goes wrong is reported and nothing is written from it", async () => {
  // The page will not load.
  let r = await runTxdmvScrape(fakes({ fetchProgramPage: async () => ({ refused: "the page answered HTTP 403" }) }).deps);
  assert.deepEqual(r.errors, ["program page not read: the page answered HTTP 403"]);
  // The page loads and lists nothing: the page changed, not the state.
  r = await runTxdmvScrape(fakes({ fetchProgramPage: async () => ({ html: "<p>moved</p>" }) }).deps);
  assert.equal(r.reportsListed, 0);
  assert.ok(r.errors[0].includes("lists no reports"));
  // One report will not download; the other is still read.
  const partial = fakes({ fetchReport: async (url) => (url.includes("1029") ? { refused: "the page answered HTTP 404" } : { bytes: makePdf(layout()) }) });
  r = await runTxdmvScrape(partial.deps);
  assert.equal(r.reportsRead, 1);
  assert.equal(r.errors.length, 1);
  assert.ok(partial.written.every((w) => w.as_of === "2026-12-14"));
  // A report whose rows do not add up writes nothing at all.
  const bad = fakes({ fetchProgramPage: async () => ({ html: PAGE(["12142026"]) }), fetchReport: async () => ({ bytes: makePdf(layout({ totalVehicles: "5,000" })) }) });
  r = await runTxdmvScrape(bad.deps);
  assert.equal(r.reportsRead, 0);
  assert.deepEqual(bad.written, []);
  assert.deepEqual(bad.sources, [], "no source row is created for a report that was not read");
  assert.ok(r.errors[0].includes("the report says 5000"));
  // Not a PDF at all.
  const junk = fakes({ fetchProgramPage: async () => ({ html: PAGE(["12142026"]) }), fetchReport: async () => ({ bytes: new TextEncoder().encode("<html>blocked</html>") }) });
  r = await runTxdmvScrape(junk.deps);
  assert.equal(r.errors.length, 1);
  assert.deepEqual(junk.written, []);
});

test("13. the job is scheduled, recorded and watched", () => {
  const wf = readFileSync(".github/workflows/scrape-txdmv.yml", "utf8");
  assert.ok(wf.includes("cron: '23 14 * * 2,5'") && wf.includes("workflow_dispatch") && wf.includes("dry_run"));
  assert.ok(wf.includes("npx tsx scripts/run-scraper-txdmv.ts"));
  const runner = readFileSync("scripts/run-scraper-txdmv.ts", "utf8");
  assert.ok(runner.includes('recordRun("scrape-txdmv"'));
  assert.ok(runner.includes("fetchAllowed(TXDMV_PROGRAM_URL") && runner.includes("fetchBytesAllowed("), "both fetches go through the robots and wait rules");
  assert.ok(runner.includes('"%PDF-"'));
  const exp = JOB_EXPECTATIONS.find((j) => j.job === "scrape-txdmv")!;
  assert.ok(exp && exp.cadenceHours >= 4 * 24 && exp.toleratedEmptyRuns === 0);
});

Promise.all(pending).then(() => {
  if (failures > 0) {
    console.error(`\n${failures} failed`);
    process.exit(1);
  }
  console.log("\nall Texas DMV tests passed");
});
