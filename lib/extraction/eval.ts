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
export function resultsFilings(recent: SubmissionsRecent, form: EvalForm, limit = form === "6-K" ? 12 : 5): EvalFiling[] {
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

// Whether a press-release exhibit is a results release. An 8-K under item
// 2.02 is one by definition. A 6-K is not: foreign filers put every kind of
// announcement on a 6-K with an EX-99.1, so the text has to say so (Codex
// review, pull request 32). Looks only at the opening, where a results
// release names itself.
const RESULTS_HEADLINE =
  /\b(?:(?:first|second|third|fourth)[- ]quarter|full[- ]year|fiscal[- ]year|annual|quarterly|unaudited)\b[^.]{0,120}\b(?:financial )?results\b|\bfinancial results\b/i;

// Notices that mention results without being them. Found by auditing the
// first 6-K backfill (2026-12-24, run 51551373425): of 26 events, about half
// were a Hong Kong "date of board meeting" notice (the board will meet to
// approve the results), a Hong Kong profit alert (a preliminary range), or
// a US notice of the date results will be reported.
// A title that names the document as something else. Looked for through
// the whole opening, because Baidu's Hong Kong notices put several hundred
// words of share-structure boilerplate before the title.
const NAMED_AS_SOMETHING_ELSE = /\bdate of (?:the )?board meeting\b|\bnotice of (?:the )?board meeting\b|\b(?:positive )?profit (?:alert|warning)\b/i;

// Wording that announces results are coming. Looked for only in the
// headline region: a real release can say, far down, when the next results
// will be reported.
const RESULTS_ARE_COMING =
  /\bto (?:report|announce|release|publish)\b[^.]{0,100}\bresults\b[^.]{0,60}\bon\b|\bwill (?:report|announce|release|publish)\b[^.]{0,160}\bresults\b/i;

// Dual-listed filers open every exhibit with the Hong Kong exchange's
// standard disclaimer; what the document is comes after it.
const HKEX_DISCLAIMER = /^.{0,200}?Hong Kong Exchanges and Clearing Limited and The Stock Exchange of Hong Kong Limited take no responsibility.{0,400}?(?:contents of this (?:announcement|document)\.)/i;

export function documentOpening(text: string, length = 3000): string {
  const flat = text.replace(/\s+/g, " ");
  return flat.replace(HKEX_DISCLAIMER, "").trim().slice(0, length);
}

export function looksLikeResultsRelease(text: string): boolean {
  const opening = documentOpening(text);
  if (NAMED_AS_SOMETHING_ELSE.test(opening)) return false;
  if (RESULTS_ARE_COMING.test(opening.slice(0, 700))) return false;
  return RESULTS_HEADLINE.test(opening);
}
