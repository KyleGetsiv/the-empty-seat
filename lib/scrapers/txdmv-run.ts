// lib/scrapers/txdmv-run.ts
// One run of the Texas DMV reader: find the reports, read the ones not yet
// finished (and the newest again, in case it was restated), keep a copy of
// each file, and write what it says. Everything it touches arrives through
// `deps`, so the whole run is tested with fakes.
// Spec: plans/lane-36-texas-dmv.md.
//
// Order for one report, and why:
//   1. fetch, 2. archive the bytes, 3. read and reconcile, 4. source row
//   linked to the archive, 5. figures, 6. mark the report finished.
// The copy is kept before anything is published from it (AGENTS.md: raw
// documents go to Storage so extraction can be re-run), and it is kept even
// when the report cannot be read, since that is when it is most needed.
// A report counts as finished only at step 6, so a run that dies between 4
// and 6 is repeated next time instead of leaving a gap for good.

import type { PdfTextItem } from "@/lib/scrapers/pdf-text";
import { TX_COMPANY_PATTERNS, parseTxReport, planTxMetrics, reportLinks, reportTitle, type ReportLink, type TxMetricRow } from "@/lib/scrapers/txdmv";

export type Fetched<T> = T | { refused: string };

export interface TxDb {
  // Company ids for the slugs this reader tracks. A slug with no company
  // row is absent from the map.
  companyIds(slugs: readonly string[]): Promise<Map<string, string>>;
  // Which of these report URLs are finished: archived, and every figure
  // written. A source row alone does not make a report finished.
  finishedReportUrls(urls: readonly string[]): Promise<Set<string>>;
  // Keeps the file as fetched and returns where it is and its hash.
  archiveReport(url: string, bytes: Uint8Array): Promise<ReportArchive>;
  // Finds or creates the source row and links the archive to it.
  ensureSource(url: string, title: string, asOf: string, archive: ReportArchive): Promise<string>;
  upsertMetric(row: TxMetricRow): Promise<"inserted" | "updated" | "unchanged">;
  markFinished(sourceId: string): Promise<void>;
}

export interface ReportArchive {
  storageKey: string;
  contentHash: string;
}

export interface TxDeps {
  fetchProgramPage(): Promise<Fetched<{ html: string }>>;
  fetchReport(url: string): Promise<Fetched<{ bytes: Uint8Array }>>;
  readPdf(bytes: Uint8Array): Promise<PdfTextItem[]>;
  db: TxDb;
  // Read and report, write nothing.
  dryRun: boolean;
  log(line: string): void;
}

export interface TxRunResult {
  reportsListed: number;
  reportsRead: number;
  // Company rows read from the reports, tracked or not.
  rowsRead: number;
  // Metric rows inserted or updated. Zero in a dry run.
  rowsChanged: number;
  // Metric rows the run would write (dry run) or did consider (real run).
  rowsPlanned: number;
  errors: string[];
}

// Which links to read this run: every report not yet finished, plus the
// newest one always, so a restated figure is picked up.
export function linksToRead(links: readonly ReportLink[], finished: ReadonlySet<string>): ReportLink[] {
  if (links.length === 0) return [];
  const newest = links[links.length - 1];
  return links.filter((l) => l === newest || !finished.has(l.url));
}

const reason = (err: unknown) => (err instanceof Error ? err.message : String(err));

export async function runTxdmvScrape(deps: TxDeps): Promise<TxRunResult> {
  const result: TxRunResult = { reportsListed: 0, reportsRead: 0, rowsRead: 0, rowsChanged: 0, rowsPlanned: 0, errors: [] };
  const page = await deps.fetchProgramPage();
  if ("refused" in page) {
    result.errors.push(`program page not read: ${page.refused}`);
    return result;
  }
  const links = reportLinks(page.html);
  result.reportsListed = links.length;
  if (links.length === 0) {
    // The page has listed reports since the program began. None at all
    // means the page changed, not that the state stopped publishing.
    result.errors.push("the program page lists no reports; its layout or file naming may have changed");
    return result;
  }

  const finished = await deps.db.finishedReportUrls(links.map((l) => l.url));
  const companyIds = await deps.db.companyIds(TX_COMPANY_PATTERNS.map((p) => p.slug));
  const todo = linksToRead(links, finished);
  deps.log(`[txdmv] ${links.length} report(s) listed, ${finished.size} finished, reading ${todo.length}`);

  for (const link of todo) {
    const got = await deps.fetchReport(link.url);
    if ("refused" in got) {
      result.errors.push(`${link.url}: not fetched: ${got.refused}`);
      continue;
    }
    // The copy first. Without it nothing is published from this file.
    let archive: ReportArchive | null = null;
    if (!deps.dryRun) {
      try {
        archive = await deps.db.archiveReport(link.url, got.bytes);
      } catch (err) {
        result.errors.push(`${link.url}: not archived, so nothing was written from it: ${reason(err)}`);
        continue;
      }
    }
    let report;
    try {
      report = parseTxReport(await deps.readPdf(got.bytes));
    } catch (err) {
      // A report that does not add up is never written from, in whole or in part.
      result.errors.push(`${link.url}: not read: ${reason(err)}`);
      continue;
    }
    result.reportsRead++;
    result.rowsRead += report.rows.length;
    if (report.asOf !== link.fileDate) deps.log(`[txdmv] note: ${link.url} is named for ${link.fileDate} and says "Data as of" ${report.asOf}; the report's own date is used`);

    let sourceId = "dry-run";
    if (archive) {
      try {
        sourceId = await deps.db.ensureSource(link.url, reportTitle(report.asOf), report.asOf, archive);
      } catch (err) {
        result.errors.push(`${link.url}: source row not written: ${reason(err)}`);
        continue;
      }
    }
    const plan = planTxMetrics(report, companyIds, sourceId);
    result.rowsPlanned += plan.rows.length;
    deps.log(`[txdmv] ${report.asOf}: ${report.totalCompanies} companies, ${report.totalVehicles} vehicles; ${plan.rows.length} tracked`);
    for (const row of report.rows) deps.log(`[txdmv]   ${String(row.vehicles).padStart(6)}  ${row.company}`);
    if (plan.notOnFile.length > 0) deps.log(`[txdmv]   tracked, but no company row on this site: ${plan.notOnFile.join("; ")}`);
    if (plan.ambiguous.length > 0) result.errors.push(`${link.url}: two report rows match one company, nothing written for it: ${plan.ambiguous.join("; ")}`);

    if (deps.dryRun) continue;
    // One failed write does not stop the others, and it leaves the report
    // unfinished, so the next run reads it again.
    let failed = 0;
    for (const row of plan.rows) {
      try {
        const outcome = await deps.db.upsertMetric(row);
        if (outcome !== "unchanged") result.rowsChanged++;
      } catch (err) {
        failed++;
        result.errors.push(`${link.url}: a figure was not written (${report.asOf}): ${reason(err)}`);
      }
    }
    // Two rows for one company also leaves it unfinished: that company's
    // figure is missing, and it should keep saying so until it is handled.
    if (failed > 0 || plan.ambiguous.length > 0) continue;
    try {
      await deps.db.markFinished(sourceId);
    } catch (err) {
      result.errors.push(`${link.url}: written, but not marked finished, so it will be read again: ${reason(err)}`);
    }
  }
  return result;
}
