// lib/extraction/eval.ts
// Pure helpers for the write-nothing evaluation of the eight-speaker
// reading (scripts/eval-wide-extraction.ts). Picks which filing to read
// from an EDGAR submissions listing. No network, no database.

import type { SubmissionsRecent } from "@/lib/scrapers/sec-edgar";

export const EVAL_FORMS = ["8-K", "6-K"] as const;
export type EvalForm = (typeof EVAL_FORMS)[number];

export interface EvalFiling {
  accessionNoDash: string;
  form: string;
  filingDate: string;
  primaryDocument: string;
}

// The most recent results filings, newest first. For an 8-K that means item
// 2.02 (results of operations). A 6-K carries no item codes, so every 6-K is
// a candidate and the caller reads them newest first until one has a
// press-release exhibit.
export function resultsFilings(recent: SubmissionsRecent, form: EvalForm, limit = 5): EvalFiling[] {
  const out: EvalFiling[] = [];
  for (let i = 0; i < recent.accessionNumber.length; i++) {
    if (recent.form[i] !== form) continue;
    if (form === "8-K" && !(recent.items[i] ?? "").split(",").map((s) => s.trim()).includes("2.02")) continue;
    out.push({
      accessionNoDash: recent.accessionNumber[i].replace(/-/g, ""),
      form,
      filingDate: recent.filingDate[i],
      primaryDocument: recent.primaryDocument[i],
    });
  }
  return out.sort((a, b) => b.filingDate.localeCompare(a.filingDate)).slice(0, limit);
}

// The name EDGAR has for a CIK must contain the name the operator typed.
// A wrong CIK would otherwise read some other company's filing under the
// expected company's name.
export function filerMatches(edgarName: string, expected: string): boolean {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const e = norm(expected);
  return e.length >= 3 && ` ${norm(edgarName)} `.includes(` ${e} `);
}

export function padCik(cik: string): string | null {
  return /^\d{1,10}$/.test(cik) ? cik.padStart(10, "0") : null;
}
