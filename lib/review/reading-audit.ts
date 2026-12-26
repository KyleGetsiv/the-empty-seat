// lib/review/reading-audit.ts
// Does a figure read from a table row sit under the period its label
// claims? Pure. Plan: plans/lane-29-reading-audit.md.
//
// verifyQuote proves the row is in the filing. It cannot prove the model
// took the number from the right column. WeRide's Q3 2026 revenue was
// published as "$99,539,000 · Three Months Ended September 30, 2026"; 99,539
// is the nine-month column of that row (found 2026-12-26).
//
// The check is deliberately timid. It answers only when the headers name
// two or more different period kinds, the row divides evenly among them,
// and the figure is found in exactly one group. Anything else is null,
// which means "no opinion", never "fine".

import { parseTableReading } from "@/lib/earnings-table";

export type PeriodKind = "three months" | "six months" | "nine months" | "year";

const HEADER_KIND = /\b(three|six|nine|twelve)\s+months\s+ended\b|\b(?:fiscal\s+)?(year|quarter)s?\s+ended\b/gi;

function toKind(word: string): PeriodKind {
  const w = word.toLowerCase();
  if (w === "three" || w === "quarter") return "three months";
  if (w === "six") return "six months";
  if (w === "nine") return "nine months";
  return "year";
}

// The period kinds a header string names, in the order it names them.
export function headerKinds(columns: string): PeriodKind[] {
  const out: PeriodKind[] = [];
  for (const m of columns.matchAll(HEADER_KIND)) out.push(toKind(m[1] ?? m[2]));
  return out;
}

// The one period kind a reading's own label names, or null when it names
// none or more than one. "Q3 2026" is a quarter; "FY 2025" is a year.
export function labelKind(period: string): PeriodKind | null {
  const kinds = new Set<PeriodKind>(headerKinds(period));
  // "three and nine months ended": both, so no single kind.
  for (const m of period.matchAll(/\b(three|six|nine|twelve)\s+and\s+(?:three|six|nine|twelve)\s+months?\b/gi)) kinds.add(toKind(m[1]));
  if (/\b(?:three|3)[\s-]+months?\b|\bQ[1-4]\b|\bquarter\b/i.test(period)) kinds.add("three months");
  if (/\b(?:six|6)[\s-]+months?\b|\bH[12]\b|\bhalf[\s-]year\b/i.test(period)) kinds.add("six months");
  if (/\b(?:nine|9)[\s-]+months?\b/i.test(period)) kinds.add("nine months");
  if (/\b(?:twelve|12)[\s-]+months?\b|\bFY\s*\d|\bfull[\s-]year\b|\bfiscal\s+year\b|\byear\s+ended\b/i.test(period)) kinds.add("year");
  return kinds.size === 1 ? [...kinds][0] : null;
}

const SCALES = [1, 1e3, 1e6, 1e9];

function magnitude(cell: string): number | null {
  const t = cell.replace(/[()$€£,\s]/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  return Math.abs(Number(t));
}

export interface ReadingToAudit {
  quote_text: string;
  value: number | null | undefined;
  period: string | null | undefined;
}

// A sentence for the owner when the figure sits under another period than
// its label says; null when it does not, or when this cannot tell.
export function readingColumnProblem(r: ReadingToAudit): string | null {
  if (typeof r.value !== "number" || !Number.isFinite(r.value) || r.value === 0 || !r.period) return null;
  const reading = parseTableReading(r.quote_text);
  if (!reading) return null;
  // "Nine Months Ended ..., Nine Months Ended ..., Three Months Ended ..."
  // is two groups: a kind repeated side by side is one group. A kind that
  // comes back after another is a layout this does not read.
  const kinds = headerKinds(reading.columns).filter((k, i, all) => i === 0 || all[i - 1] !== k);
  if (kinds.length < 2 || new Set(kinds).size !== kinds.length) return null;
  const cells = reading.values.map(magnitude);
  if (cells.length === 0 || cells.some((c) => c === null) || cells.length % kinds.length !== 0) return null;
  const claimed = labelKind(r.period);
  if (!claimed || !kinds.includes(claimed)) return null;
  const width = cells.length / kinds.length;
  const want = Math.abs(r.value);
  const groups = new Set<number>();
  cells.forEach((c, i) => {
    if (SCALES.some((s) => Math.abs(c! * s - want) <= 1e-9 * want)) groups.add(Math.floor(i / width));
  });
  if (groups.size !== 1) return null;
  const actual = kinds[[...groups][0]];
  if (actual === claimed) return null;
  return `the figure sits in the row's "${actual}" columns but is labeled "${r.period}"`;
}
