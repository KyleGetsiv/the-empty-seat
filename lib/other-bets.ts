// lib/other-bets.ts
// Alphabet's reported Other Bets revenue, by quarter (lane 60). The owner's
// choice of 2026-12-28: one reported line above the Waymo revenue model,
// marked as the segment and not Waymo alone.
//
// Pure. The figures are not typed in here or anywhere: each is a table
// reading already on the site's earnings pages, read from an Alphabet filing,
// checked word for word against the stored document and approved. This file
// only chooses which of those readings is a quarter's Other Bets revenue, and
// it is strict about it. A reading is used only when all of these hold:
//
//   - the document is Alphabet's own;
//   - the row's label is exactly "Other Bets", under no section or under a
//     revenue section (the operating loss row has the same label);
//   - it was read as revenue, for the document's own quarter, and the column
//     check finds nothing wrong (lib/review/reading-audit.ts);
//   - the figure is the cell under the document's own year, in millions,
//     and that cell is not in brackets (a loss).
//
// The column is known when the heading names one year per cell. A 10-Q often
// prints "Three Months Ended" with the years on a line the reading did not
// keep. Such a row is used only when the cell just before the figure equals
// the same quarter a year earlier, as that quarter's own filing reported it
// under a heading with years (lane 61). Alphabet prints last year beside this
// year, so that match places the figure in this year's column. With no such
// match the row is not used.
//
// Two documents can report one quarter (the earnings release and the 10-Q).
// If they agree, the earnings release is cited. If they disagree, the quarter
// is withheld and named: nothing is chosen between two filings.
//
// These are disclosed figures with a source, a period and a tier (company).
// They are not a model and they are never an input to one: no file under the
// revenue build imports this.

import { parseTableReading } from "@/lib/earnings-table";
import { readingColumnProblem } from "@/lib/review/reading-audit";
import type { PublicEarningsEvent } from "@/lib/earnings-types";

export const OTHER_BETS_FILER_SLUG = "alphabet";
const ROW_LABEL = /^other bets$/i;
const QUARTER = /^Q([1-4]) (\d{4})$/;
const QUARTER_END: Record<string, string> = { "march 31": "1", "june 30": "2", "september 30": "3", "december 31": "4" };

export interface OtherBetsQuarter {
  quarter: string;
  revenueUsd: number;
  // The document page on this site, which carries the filing's link.
  slug: string;
  eventType: string;
}

export interface OtherBetsResult {
  quarters: OtherBetsQuarter[];
  withheld: { quarter: string; why: string }[];
}

// "Q3 2026", or "three months ended September 30, 2026", as a quarter label.
// A six-month, nine-month or annual period is not a quarter and gives null.
export function quarterOfPeriod(period: string | null | undefined): string | null {
  if (!period) return null;
  const p = period.trim();
  if (QUARTER.test(p)) return p;
  const m = /^(?:the )?(?:three months|quarter) ended (march 31|june 30|september 30|december 31),? (\d{4})$/i.exec(p);
  return m ? `Q${QUARTER_END[m[1].toLowerCase()]} ${m[2]}` : null;
}

// A cell of the row as whole millions. A cell in brackets is a negative
// number: revenue is never one, so a row whose matching cell is bracketed is
// the operating loss row read under the wrong label, and it is not used.
const cellMillions = (cell: string): number | null => {
  const m = /^\$?\s*(\d[\d,]*)$/.exec(cell.trim());
  return m ? Number(m[1].replace(/,/g, "")) : null;
};

const sortKey = (q: string): number => {
  const m = QUARTER.exec(q);
  return m ? Number(m[2]) * 4 + Number(m[1]) : 0;
};

export function otherBetsRevenue(events: readonly PublicEarningsEvent[]): OtherBetsResult {
  const found = new Map<string, OtherBetsQuarter[]>();
  const unplaced: { hit: OtherBetsQuarter; before: number | null }[] = [];
  for (const ev of events) {
    if (ev.companySlug !== OTHER_BETS_FILER_SLUG || !QUARTER.test(ev.fiscalPeriod)) continue;
    for (const m of ev.mentions) {
      if (m.metricSlug !== "revenue_usd" || typeof m.metricValue !== "number" || !(m.metricValue > 0)) continue;
      if (quarterOfPeriod(m.metricPeriod) !== ev.fiscalPeriod) continue;
      const reading = parseTableReading(m.quoteText);
      if (!reading || !ROW_LABEL.test(reading.rowLabel.trim())) continue;
      if (reading.section && !/revenue/i.test(reading.section)) continue;
      if (readingColumnProblem({ quote_text: m.quoteText, value: m.metricValue, period: m.metricPeriod })) continue;
      const millions = m.metricValue / 1_000_000;
      if (!Number.isInteger(millions)) continue;
      // The figure must sit in the document's own year's column. A release
      // prints last year beside this year, and a reading that picked last
      // year's cell under this quarter's label would otherwise pass (Codex
      // review, pull request 172). The column is known only when the
      // heading names one year per cell; any other table is not used.
      const years: string[] = reading.columns.match(/\b20\d{2}\b/g) ?? [];
      const docYear = QUARTER.exec(ev.fiscalPeriod)![2];
      const hit: OtherBetsQuarter = { quarter: ev.fiscalPeriod, revenueUsd: m.metricValue, slug: ev.slug, eventType: ev.eventType };
      if (years.length === 0) {
        // No year in the heading: kept for the second pass below.
        const at = reading.values.map((v, i) => (cellMillions(v) === millions ? i : -1)).filter((i) => i >= 0);
        if (at.length === 1 && at[0] >= 1) unplaced.push({ hit, before: cellMillions(reading.values[at[0] - 1]) });
        continue;
      }
      if (years.length !== reading.values.length || years.filter((y) => y === docYear).length !== 1) continue;
      if (cellMillions(reading.values[years.indexOf(docYear)]) !== millions) continue;
      const list = found.get(ev.fiscalPeriod) ?? [];
      list.push(hit);
      found.set(ev.fiscalPeriod, list);
    }
  }
  // Second pass. The year-earlier quarter must itself have been placed by a
  // heading with years, by filings that agree: a row placed here never
  // places another.
  const placed = new Map<string, number>();
  for (const [quarter, list] of found) {
    const values = new Set(list.map((l) => l.revenueUsd));
    if (values.size === 1) placed.set(quarter, list[0].revenueUsd / 1_000_000);
  }
  // A quarter with any no-year reading on file that gives another figure is
  // in dispute, whether or not that reading is placed below. It anchors
  // nothing (Codex review, pull request 173).
  for (const u of unplaced) {
    const own = placed.get(u.hit.quarter);
    if (own != null && own !== u.hit.revenueUsd / 1_000_000) placed.delete(u.hit.quarter);
  }
  for (const u of unplaced) {
    const q = QUARTER.exec(u.hit.quarter)!;
    const yearEarlier = placed.get(`Q${q[1]} ${Number(q[2]) - 1}`);
    if (yearEarlier == null || u.before !== yearEarlier) continue;
    const list = found.get(u.hit.quarter) ?? [];
    list.push(u.hit);
    found.set(u.hit.quarter, list);
  }
  const quarters: OtherBetsQuarter[] = [];
  const withheld: { quarter: string; why: string }[] = [];
  for (const [quarter, list] of found) {
    const values = new Set(list.map((l) => l.revenueUsd));
    if (values.size > 1) {
      withheld.push({ quarter, why: "two filings on file give different figures" });
      continue;
    }
    // The earnings release where there is one, else the first document.
    quarters.push(list.find((l) => /8-K/i.test(l.eventType)) ?? list[0]);
  }
  quarters.sort((a, b) => sortKey(a.quarter) - sortKey(b.quarter));
  withheld.sort((a, b) => sortKey(a.quarter) - sortKey(b.quarter));
  return { quarters, withheld };
}

// Dollars in millions, as the filings print them: 372,000,000 is "372".
export const showMillions = (usd: number): string => Math.round(usd / 1_000_000).toLocaleString("en-US");

// The section's first sentences, from the newest quarter on file.
export function otherBetsTakeaway(r: OtherBetsResult): string | null {
  const last = r.quarters.at(-1);
  if (!last) return null;
  return `Alphabet reported $${showMillions(last.revenueUsd)} million of Other Bets revenue for ${last.quarter}. Other Bets is the segment Waymo sits in, and it holds other businesses too.`;
}
