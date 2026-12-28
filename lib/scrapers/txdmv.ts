// lib/scrapers/txdmv.ts
// Texas Department of Motor Vehicles, Automated Motor Vehicle Authorization
// Program: the "Company and Vehicle Summary Report", a one-page PDF posted
// every two weeks or so. Each row is a company and how many automated
// vehicles it has authorized in Texas. Spec: plans/lane-36-texas-dmv.md.
//
// What the number is, and is not. It counts vehicles AUTHORIZED under the
// state program. It is not a count of vehicles in service, and it is not a
// fleet size: an operator can hold authorizations for vehicles that are
// parked, in testing or not yet delivered. So it is stored as its own
// metric (tx_authorized_vehicles), scoped to Texas, tier regulatory, and
// never as fleet_size.
//
// Everything in this file is pure: no network, no database, no clock. The
// runner (scripts/run-scraper-txdmv.ts) does the fetching and writing.

import type { PdfTextItem } from "@/lib/scrapers/pdf-text";

export const TXDMV_PROGRAM_URL = "https://www.txdmv.gov/AVprogram";
export const TXDMV_PUBLISHER = "Texas Department of Motor Vehicles";
export const TX_METRIC = "tx_authorized_vehicles";
export const TX_SCOPE = "Texas";
export const TX_NOTE =
  "Vehicles authorized under the Texas Automated Motor Vehicle Authorization Program, as the state reports them. An authorization count, not vehicles in service, and not a fleet size.";

// --- Finding the reports ----------------------------------------------------

export interface ReportLink {
  url: string;
  // The date in the file name, as YYYY-MM-DD. The report's own "Data as of"
  // line is the date of record; this one is only used to order the links.
  fileDate: string;
}

// Links to report PDFs on the program page. The file name carries the date
// as MMDDYYYY: AV_Program_Report_12142026.pdf.
export function reportLinks(html: string, base = TXDMV_PROGRAM_URL): ReportLink[] {
  const seen = new Map<string, ReportLink>();
  for (const m of html.matchAll(/href="([^"]*AV_Program_Report_(\d{2})(\d{2})(\d{4})\.pdf)"/gi)) {
    let url: URL;
    try {
      url = new URL(m[1].replace(/&amp;/g, "&"), base);
    } catch {
      continue;
    }
    // Only the state's own site, over https. A link that points anywhere
    // else is not a Texas DMV report, whatever its file name says.
    if (url.protocol !== "https:" || !/(^|\.)txdmv\.gov$/i.test(url.hostname)) continue;
    const fileDate = `${m[4]}-${m[2]}-${m[3]}`;
    if (Number.isNaN(new Date(`${fileDate}T00:00:00Z`).getTime())) continue;
    seen.set(url.href, { url: url.href, fileDate });
  }
  return [...seen.values()].sort((a, b) => (a.fileDate < b.fileDate ? -1 : a.fileDate > b.fileDate ? 1 : 0));
}

// --- Reading one report -----------------------------------------------------

export interface TxReportRow {
  company: string;
  vehicles: number;
}

export interface TxReport {
  asOf: string;
  rows: TxReportRow[];
  totalCompanies: number;
  totalVehicles: number;
}

// Thrown when a report cannot be read with certainty. The message says what
// did not add up; nothing is written from a report that throws.
export class TxReportError extends Error {}

const SAME_LINE = 2.5;

interface Line {
  page: number;
  y: number;
  items: PdfTextItem[];
  text: string;
}

function toLines(items: readonly PdfTextItem[]): Line[] {
  const sorted = [...items].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const item of sorted) {
    const last = lines[lines.length - 1];
    if (last && last.page === item.page && Math.abs(last.y - item.y) <= SAME_LINE) last.items.push(item);
    else lines.push({ page: item.page, y: item.y, items: [item], text: "" });
  }
  for (const line of lines) {
    line.items.sort((a, b) => a.x - b.x);
    line.text = line.items.map((i) => i.text).join(" ").replace(/\s+/g, " ").trim();
  }
  return lines;
}

const int = (text: string) => Number(text.replace(/,/g, ""));

// The report, from the positioned text of its PDF.
//
// A PDF stores a table as loose text at coordinates. A long company name
// wraps onto two lines while its number sits between them, so reading line
// by line would split one company in two. Instead: every number in the
// right-hand column is a row, and every piece of text in the left-hand
// column belongs to the number nearest to it in height.
//
// The report prints its own totals. A reading is accepted only if the rows
// it found add up to both of them. That check is what makes it safe to
// publish these figures without a person looking: a row missed, doubled or
// misread changes the count or the sum.
export function parseTxReport(items: readonly PdfTextItem[]): TxReport {
  const lines = toLines(items);
  const find = (re: RegExp) => {
    for (const line of lines) {
      const m = line.text.match(re);
      if (m) return { line, m };
    }
    return null;
  };

  const date = find(/Data as of:?\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i);
  if (!date) throw new TxReportError('no "Data as of" date found');
  const asOf = `${date.m[3]}-${date.m[1].padStart(2, "0")}-${date.m[2].padStart(2, "0")}`;
  if (Number.isNaN(new Date(`${asOf}T00:00:00Z`).getTime())) throw new TxReportError(`the "Data as of" date is not a date: ${date.m[0]}`);

  const header = find(/Company Name.*Automated Motor Vehicles/i);
  if (!header) throw new TxReportError('no table header ("Company Name", "Automated Motor Vehicles") found');
  const rightHead = header.line.items.find((i) => /^Automated\b/i.test(i.text));
  if (!rightHead) throw new TxReportError("the vehicles column could not be located");
  // Numbers are centered under a header wider than any of them, so they
  // start to its right. Names stop at the cell border to its left.
  const boundary = rightHead.x - 15;

  const companies = find(/Total Companies:?\s*([\d,]+)/i);
  const vehicles = find(/Total Automated Vehicles:?\s*([\d,]+)/i);
  if (!companies || !vehicles) throw new TxReportError("the report's totals were not found");
  const totalCompanies = int(companies.m[1]);
  const totalVehicles = int(vehicles.m[1]);

  // The table: after the header and before the totals, in reading order.
  const after = (line: Line, ref: Line) => line.page > ref.page || (line.page === ref.page && line.y < ref.y - SAME_LINE);
  const before = (line: Line, ref: Line) => line.page < ref.page || (line.page === ref.page && line.y > ref.y + SAME_LINE);
  const table = lines.filter((l) => after(l, header.line) && before(l, companies.line));

  interface Slot {
    page: number;
    y: number;
    vehicles: number;
    parts: PdfTextItem[];
  }
  const slots: Slot[] = [];
  const names: PdfTextItem[] = [];
  for (const line of table) {
    const right = line.items.filter((i) => i.x >= boundary);
    names.push(...line.items.filter((i) => i.x < boundary));
    if (right.length === 0) continue;
    const text = right.map((i) => i.text).join("").replace(/\s+/g, "");
    if (!/^\d{1,3}(,\d{3})*$|^\d+$/.test(text)) throw new TxReportError(`the vehicles column holds something that is not a count: "${right.map((i) => i.text).join(" ")}"`);
    slots.push({ page: line.page, y: line.y, vehicles: int(text), parts: [] });
  }
  if (slots.length === 0) throw new TxReportError("no rows found in the table");

  for (const part of names) {
    let best: Slot | null = null;
    for (const slot of slots) {
      if (slot.page !== part.page) continue;
      if (!best || Math.abs(slot.y - part.y) < Math.abs(best.y - part.y)) best = slot;
    }
    if (!best) throw new TxReportError(`a company name has no count on its page: "${part.text}"`);
    best.parts.push(part);
  }

  const rows: TxReportRow[] = slots.map((slot) => ({
    company: slot.parts
      .sort((a, b) => b.y - a.y || a.x - b.x)
      .map((p) => p.text)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim(),
    vehicles: slot.vehicles,
  }));
  const unnamed = rows.filter((r) => r.company === "");
  if (unnamed.length > 0) throw new TxReportError(`${unnamed.length} count(s) have no company name beside them`);

  const sum = rows.reduce((n, r) => n + r.vehicles, 0);
  if (rows.length !== totalCompanies) throw new TxReportError(`read ${rows.length} companies; the report says ${totalCompanies}`);
  if (sum !== totalVehicles) throw new TxReportError(`the rows add up to ${sum} vehicles; the report says ${totalVehicles}`);
  return { asOf, rows, totalCompanies, totalVehicles };
}

// --- Whose row is whose -----------------------------------------------------

// The legal names in the report, matched to this site's company slugs. A
// company in the report with no pattern here (the trucking operators) is
// not stored. A pattern whose company is not on file is skipped and logged.
// Each pattern is anchored on a word no other company's name contains.
export const TX_COMPANY_PATTERNS: readonly { slug: string; pattern: RegExp }[] = [
  { slug: "tesla", pattern: /\bTesla Robotaxi\b/i },
  { slug: "waymo", pattern: /\bWaymo\b/i },
  { slug: "zoox", pattern: /\bZoox\b/i },
  { slug: "avride", pattern: /\bAvride\b/i },
  { slug: "may-mobility", pattern: /\bMay Mobility\b/i },
  { slug: "nuro", pattern: /\bNuro\b/i },
];

export function companySlugFor(name: string): string | null {
  const hits = TX_COMPANY_PATTERNS.filter((p) => p.pattern.test(name));
  // A name that matches two companies is not guessed at.
  return hits.length === 1 ? hits[0].slug : null;
}

export interface TxMetricRow {
  company_id: string;
  metric: typeof TX_METRIC;
  value: number;
  as_of: string;
  scope: typeof TX_SCOPE;
  source_id: string;
  source_tier: "regulatory";
  stated_by: string;
  notes: string;
}

export interface TxPlan {
  rows: TxMetricRow[];
  // Report rows for companies this site tracks by pattern but has no
  // company row for, and report rows nobody tracks. For the log.
  notOnFile: string[];
  untracked: string[];
  // Two report rows that resolve to one company. Never summed or picked.
  ambiguous: string[];
}

// What one report would write. Pure: the runner supplies the ids.
export function planTxMetrics(report: TxReport, companyIdBySlug: ReadonlyMap<string, string>, sourceId: string): TxPlan {
  const bySlug = new Map<string, TxReportRow[]>();
  const untracked: string[] = [];
  for (const row of report.rows) {
    const slug = companySlugFor(row.company);
    if (!slug) {
      untracked.push(row.company);
      continue;
    }
    bySlug.set(slug, [...(bySlug.get(slug) ?? []), row]);
  }
  const rows: TxMetricRow[] = [];
  const notOnFile: string[] = [];
  const ambiguous: string[] = [];
  for (const [slug, matched] of bySlug) {
    if (matched.length > 1) {
      ambiguous.push(`${slug}: ${matched.map((m) => m.company).join(" / ")}`);
      continue;
    }
    const companyId = companyIdBySlug.get(slug);
    if (!companyId) {
      notOnFile.push(`${matched[0].company} (${slug})`);
      continue;
    }
    rows.push({
      company_id: companyId,
      metric: TX_METRIC,
      value: matched[0].vehicles,
      as_of: report.asOf,
      scope: TX_SCOPE,
      source_id: sourceId,
      source_tier: "regulatory",
      stated_by: TXDMV_PUBLISHER,
      notes: TX_NOTE,
    });
  }
  return { rows, notOnFile, untracked, ambiguous };
}

export function reportTitle(asOf: string): string {
  const d = new Date(`${asOf}T00:00:00Z`);
  return `Automated Motor Vehicle Authorization Program: Company and Vehicle Summary Report, data as of ${d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
}

// Where a report's bytes are kept in Storage. The hash is in the name, so
// if the state replaces a file under the same address, the copy the earlier
// figures came from is not overwritten.
export const ARCHIVE_PREFIX = "txdmv/";

export function archiveKey(reportUrl: string, contentHash: string): string {
  const file = (reportUrl.split("/").pop() ?? "report.pdf").replace(/[^A-Za-z0-9._-]/g, "_").replace(/\.pdf$/i, "");
  return `${ARCHIVE_PREFIX}${file}-${contentHash.slice(0, 12)}.pdf`;
}

// A report is finished when this reader archived it and stamped the source
// row after writing the last figure. A source row alone is not enough: it
// is created before the figures, and a run can stop between the two.
export function isFinished(source: { storage_key: string | null; scraped_at: string | null }): boolean {
  return !!source.scraped_at && !!source.storage_key && source.storage_key.startsWith(ARCHIVE_PREFIX);
}
