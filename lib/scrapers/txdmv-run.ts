// lib/scrapers/txdmv-run.ts
// One run of the Texas DMV reader: find the reports, read the ones not yet
// on file (and the newest again, in case it was restated), and write what
// they say. Everything it touches arrives through `deps`, so the whole run
// is tested with fakes. Spec: plans/lane-36-texas-dmv.md.

import type { PdfTextItem } from "@/lib/scrapers/pdf-text";
import { TX_COMPANY_PATTERNS, TxReportError, parseTxReport, planTxMetrics, reportLinks, reportTitle, type ReportLink, type TxMetricRow } from "@/lib/scrapers/txdmv";

export type Fetched<T> = T | { refused: string };

export interface TxDb {
  // Company ids for the slugs this reader tracks. A slug with no company
  // row is absent from the map.
  companyIds(slugs: readonly string[]): Promise<Map<string, string>>;
  // Which of these report URLs already have a source row.
  knownSourceUrls(urls: readonly string[]): Promise<Set<string>>;
  ensureSource(url: string, title: string, asOf: string): Promise<string>;
  upsertMetric(row: TxMetricRow): Promise<"inserted" | "updated" | "unchanged">;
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

// Which links to read this run: every report not yet on file, plus the
// newest one always, so a restated figure is picked up.
export function linksToRead(links: readonly ReportLink[], known: ReadonlySet<string>): ReportLink[] {
  if (links.length === 0) return [];
  const newest = links[links.length - 1];
  return links.filter((l) => l === newest || !known.has(l.url));
}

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

  const known = await deps.db.knownSourceUrls(links.map((l) => l.url));
  const companyIds = await deps.db.companyIds(TX_COMPANY_PATTERNS.map((p) => p.slug));
  const todo = linksToRead(links, known);
  deps.log(`[txdmv] ${links.length} report(s) listed, ${known.size} on file, reading ${todo.length}`);

  for (const link of todo) {
    const got = await deps.fetchReport(link.url);
    if ("refused" in got) {
      result.errors.push(`${link.url}: not fetched: ${got.refused}`);
      continue;
    }
    let report;
    try {
      report = parseTxReport(await deps.readPdf(got.bytes));
    } catch (err) {
      // A report that does not add up is never written from, in whole or in part.
      result.errors.push(`${link.url}: not read: ${err instanceof TxReportError || err instanceof Error ? err.message : String(err)}`);
      continue;
    }
    result.reportsRead++;
    result.rowsRead += report.rows.length;
    if (report.asOf !== link.fileDate) deps.log(`[txdmv] note: ${link.url} is named for ${link.fileDate} and says "Data as of" ${report.asOf}; the report's own date is used`);

    const sourceId = deps.dryRun ? "dry-run" : await deps.db.ensureSource(link.url, reportTitle(report.asOf), report.asOf);
    const plan = planTxMetrics(report, companyIds, sourceId);
    result.rowsPlanned += plan.rows.length;
    deps.log(`[txdmv] ${report.asOf}: ${report.totalCompanies} companies, ${report.totalVehicles} vehicles; ${plan.rows.length} tracked`);
    for (const row of report.rows) deps.log(`[txdmv]   ${String(row.vehicles).padStart(6)}  ${row.company}`);
    if (plan.notOnFile.length > 0) deps.log(`[txdmv]   tracked, but no company row on this site: ${plan.notOnFile.join("; ")}`);
    if (plan.ambiguous.length > 0) result.errors.push(`${link.url}: two report rows match one company, nothing written for it: ${plan.ambiguous.join("; ")}`);

    if (deps.dryRun) continue;
    for (const row of plan.rows) {
      const outcome = await deps.db.upsertMetric(row);
      if (outcome !== "unchanged") result.rowsChanged++;
    }
  }
  return result;
}
