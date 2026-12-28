// The Texas DMV reader: finding reports, reading a PDF table, deciding what
// to write, and one whole run with fakes. No network, no database.
// Run: npx tsx scripts/test-txdmv.ts
// Plan: plans/lane-36-texas-dmv.md.

import { strict as assert } from "assert";
import { readFileSync } from "fs";
import { SUBJECT_MEASURE, buildChangelog } from "@/lib/changelog";
import { JOB_EXPECTATIONS } from "@/lib/job-health";
import { pdfTextItems, type PdfTextItem } from "@/lib/scrapers/pdf-text";
import { TX_METRIC, TX_NOTE, TxReportError, archiveKey, companySlugFor, isFinished, parseTxReport, planTxMetrics, reportLinks, reportTitle, type TxMetricRow } from "@/lib/scrapers/txdmv";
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

// A fake database that keeps state across runs, so "run it again" is tested
// the way it happens: sources, their archive link and finished stamp, and
// the figures.
interface FakeState {
  stored: Map<string, number>;
  sources: Map<string, { id: string; storageKey: string | null; finished: boolean }>;
  archived: string[];
}
const newState = (): FakeState => ({ stored: new Map(), sources: new Map(), archived: [] });

function fakes(over: Partial<TxDeps> & { known?: string[]; stored?: Map<string, number>; state?: FakeState; failWrite?: (row: TxMetricRow) => boolean; failArchive?: boolean; failFinish?: boolean } = {}) {
  const written: TxMetricRow[] = [];
  const sources: string[] = [];
  const fetched: string[] = [];
  const steps: string[] = [];
  const state = over.state ?? newState();
  if (over.stored) state.stored = over.stored;
  for (const url of over.known ?? []) state.sources.set(url, { id: `src:${url.slice(-12)}`, storageKey: "txdmv/x.pdf", finished: true });
  const stored = state.stored;
  const db: TxDb = {
    companyIds: async () => COMPANY_IDS,
    finishedReportUrls: async (urls) => new Set(urls.filter((u) => state.sources.get(u)?.finished)),
    archiveReport: async (url, bytes) => {
      if (over.failArchive) throw new Error("storage upload failed: bucket is full");
      steps.push(`archive ${url.slice(-12)}`);
      const storageKey = archiveKey(url, String(bytes.length).padStart(12, "0"));
      state.archived.push(storageKey);
      return { storageKey, contentHash: String(bytes.length) };
    },
    ensureSource: async (url, _title, _asOf, archive) => {
      steps.push(`source ${url.slice(-12)}`);
      sources.push(url);
      const had = state.sources.get(url);
      const id = had?.id ?? `src:${url.slice(-12)}`;
      // A changed archive makes the report unfinished again.
      state.sources.set(url, { id, storageKey: archive.storageKey, finished: had?.storageKey === archive.storageKey ? had.finished : false });
      return id;
    },
    upsertMetric: async (row) => {
      if (over.failWrite?.(row)) throw new Error("disclosed_metrics insert failed: connection reset");
      steps.push(`figure ${row.company_id} ${row.as_of}`);
      written.push(row);
      const key = `${row.company_id}:${row.as_of}`;
      const before = stored.get(key);
      stored.set(key, row.value);
      return before === undefined ? "inserted" : before === row.value ? "unchanged" : "updated";
    },
    markFinished: async (sourceId) => {
      if (over.failFinish) throw new Error("sources update failed: timeout");
      steps.push(`finished ${sourceId.slice(-12)}`);
      for (const s of state.sources.values()) if (s.id === sourceId) s.finished = true;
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
  return { deps, written, sources, fetched, stored, state, steps };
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

test("12b. the file is kept before anything is published from it, and linked from the source", async () => {
  const f = fakes({ fetchProgramPage: async () => ({ html: PAGE(["12142026"]) }) });
  const r = await runTxdmvScrape(f.deps);
  assert.deepEqual(r.errors, []);
  // Archive, then the source row, then figures, then the finished stamp.
  assert.equal(f.steps[0], "archive 12142026.pdf");
  assert.equal(f.steps[1], "source 12142026.pdf");
  assert.ok(f.steps.slice(2, -1).every((s) => s.startsWith("figure ")) && f.steps.length === 7);
  assert.equal(f.steps[f.steps.length - 1], "finished 12142026.pdf");
  const source = f.state.sources.get(URL_FOR("12142026"))!;
  assert.ok(source.storageKey?.startsWith("txdmv/AV_Program_Report_12142026-") && source.storageKey.endsWith(".pdf"));
  assert.deepEqual(f.state.archived, [source.storageKey]);
  // No copy, no figures.
  const none = fakes({ failArchive: true, fetchProgramPage: async () => ({ html: PAGE(["12142026"]) }) });
  const failed = await runTxdmvScrape(none.deps);
  assert.deepEqual(none.written, []);
  assert.deepEqual(none.sources, []);
  assert.ok(failed.errors[0].includes("not archived, so nothing was written from it"));
  // A report that cannot be read is still kept, so the reader can be fixed and run again.
  const bad = fakes({ fetchProgramPage: async () => ({ html: PAGE(["12142026"]) }), fetchReport: async () => ({ bytes: makePdf(layout({ totalVehicles: "5,000" })) }) });
  await runTxdmvScrape(bad.deps);
  assert.equal(bad.state.archived.length, 1);
  assert.deepEqual(bad.written, []);
  // A dry run keeps nothing.
  const dry = fakes({ dryRun: true });
  await runTxdmvScrape(dry.deps);
  assert.deepEqual(dry.state.archived, []);
  assert.deepEqual(dry.steps, []);
  // The key carries the hash, so a replaced file does not overwrite the copy earlier figures came from.
  assert.equal(archiveKey(URL_FOR("12142026"), "abcdef0123456789"), "txdmv/AV_Program_Report_12142026-abcdef012345.pdf");
  assert.notEqual(archiveKey(URL_FOR("12142026"), "a".repeat(64)), archiveKey(URL_FOR("12142026"), "b".repeat(64)));
  assert.equal(archiveKey("https://www.txdmv.gov/x/../we ird%2F.pdf", "0".repeat(64)).includes("/", 6), false);
});

test("12c. a report whose figures did not all get written is read again on the next run", async () => {
  // Two reports to backfill. In the older one, the second company's write fails.
  const state = newState();
  let failing = true;
  const failWrite = (row: TxMetricRow) => failing && row.as_of === "2026-10-29" && row.company_id === "id-waymo";
  const first = fakes({ state, failWrite });
  const r1 = await runTxdmvScrape(first.deps);
  assert.equal(r1.errors.length, 1);
  assert.ok(r1.errors[0].includes("a figure was not written (2026-10-29)"));
  // The other companies in that report were still written, and the newer report is whole.
  assert.equal(state.stored.get("id-tesla:2026-10-29"), 1080);
  assert.equal(state.stored.has("id-waymo:2026-10-29"), false);
  assert.equal(state.stored.get("id-waymo:2026-12-14"), 1535);
  assert.equal(state.sources.get(URL_FOR("10292026"))!.finished, false);
  assert.equal(state.sources.get(URL_FOR("12142026"))!.finished, true);
  // Next run: the older report is not skipped for having a source row.
  failing = false;
  const second = fakes({ state, failWrite });
  const r2 = await runTxdmvScrape(second.deps);
  assert.deepEqual(r2.errors, []);
  assert.deepEqual(second.fetched, [URL_FOR("10292026"), URL_FOR("12142026")]);
  assert.equal(state.stored.get("id-waymo:2026-10-29"), 1535);
  assert.equal(r2.rowsChanged, 1, "only the missing figure is new");
  assert.equal(state.sources.get(URL_FOR("10292026"))!.finished, true);
  // And once finished it is left alone.
  const third = fakes({ state });
  await runTxdmvScrape(third.deps);
  assert.deepEqual(third.fetched, [URL_FOR("12142026")]);
});

test("12d. finished means archived by this reader and stamped; nothing less", async () => {
  assert.equal(isFinished({ storage_key: "txdmv/AV_Program_Report_12142026-abc.pdf", scraped_at: "2026-12-28T00:00:00Z" }), true);
  assert.equal(isFinished({ storage_key: "txdmv/AV_Program_Report_12142026-abc.pdf", scraped_at: null }), false);
  // A source row made by hand for the same address, or by another reader.
  assert.equal(isFinished({ storage_key: null, scraped_at: "2026-12-28T00:00:00Z" }), false);
  assert.equal(isFinished({ storage_key: "cpuc/x", scraped_at: "2026-12-28T00:00:00Z" }), false);
  // The stamp failing is reported, and the report is read again.
  const state = newState();
  const r = await runTxdmvScrape(fakes({ state, failFinish: true, fetchProgramPage: async () => ({ html: PAGE(["10292026", "12142026"]) }) }).deps);
  assert.equal(r.errors.length, 2);
  assert.ok(r.errors.every((e) => e.includes("not marked finished")));
  assert.deepEqual((await runTxdmvScrape(fakes({ state }).deps)).errors, []);
  // Two rows for one company: that company's figure is missing, so the report stays unfinished and keeps saying so.
  const doubled = newState();
  const twoRows = async () => ({ bytes: makePdf(layout({ rows: [...DEC_14, ["Waymo Texas Holdings LLC", 5]] })) });
  const one = fakes({ state: doubled, fetchProgramPage: async () => ({ html: PAGE(["12142026"]) }), fetchReport: twoRows });
  const out = await runTxdmvScrape(one.deps);
  assert.ok(out.errors[0].includes("two report rows match one company"));
  assert.equal(doubled.sources.get(URL_FOR("12142026"))!.finished, false);
  assert.equal(doubled.stored.get("id-tesla:2026-12-14"), 2295, "the other companies are still written");
});

test("12e. the changelog names the figure for what it is, and it never marks a scoreboard cell", () => {
  // Every write is logged by the database (migration 0023) and listed on /changelog.
  const change = {
    id: "c-1",
    changed_at: "2026-12-28T15:00:00Z",
    table_name: "disclosed_metrics",
    record_id: "r-1",
    company_id: "id-tesla",
    program_id: null,
    earnings_event_id: null,
    subject: TX_METRIC,
    field: "value",
    old_value: null,
    new_value: "2295",
    as_of: "2026-12-14",
    source_id: "s-1",
    source_tier: "regulatory",
    kind: "added",
  };
  const lookups = {
    companies: new Map([["id-tesla", { name: "Tesla" }]]),
    programs: new Map(),
    programByCompany: new Map([["id-tesla", { name: "Tesla Robotaxi", slug: "tesla-robotaxi" }]]),
    rankedSlugs: new Set(["tesla-robotaxi"]),
    sources: new Map([["s-1", { url: URL_FOR("12142026") }]]),
    events: new Map(),
  };
  const [entry] = buildChangelog([change], lookups)[0].entries;
  assert.equal(entry.what, "Vehicles authorized in Texas");
  assert.equal(entry.to, "2,295");
  assert.equal(entry.tier, "regulator");
  assert.equal(entry.who, "Tesla Robotaxi");
  assert.equal(entry.sourceUrl, URL_FOR("12142026"));
  // It is not one of the four measures, so no scoreboard cell says "changed" because of it.
  assert.ok(!(TX_METRIC in SUBJECT_MEASURE));
});

test("13. the job is scheduled, recorded and watched", () => {
  const wf = readFileSync(".github/workflows/scrape-txdmv.yml", "utf8");
  assert.ok(wf.includes("cron: '23 14 * * 2,5'") && wf.includes("workflow_dispatch") && wf.includes("dry_run"));
  assert.ok(wf.includes("npx tsx scripts/run-scraper-txdmv.ts"));
  const runner = readFileSync("scripts/run-scraper-txdmv.ts", "utf8");
  assert.ok(runner.includes('recordRun("scrape-txdmv"'));
  assert.ok(runner.includes("fetchAllowed(TXDMV_PROGRAM_URL") && runner.includes("fetchBytesAllowed("), "both fetches go through the robots and wait rules");
  assert.ok(runner.includes('"%PDF-"'));
  // The runner archives to the shared private bucket and decides "finished" with the tested rule.
  assert.ok(runner.includes('const STORAGE_BUCKET = "scraped-raw"') && runner.includes("public: false") && runner.includes("isFinished(s)"));
  assert.ok(!/scraped_at: new Date\(\)\.toISOString\(\)[^}]*storage_key/.test(runner), "a new source row is not stamped finished when it is created");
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
