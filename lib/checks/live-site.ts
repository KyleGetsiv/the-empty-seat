// lib/checks/live-site.ts
// What a reader must never see on a public page. Pure: takes a page's HTML,
// returns findings. The script (scripts/check-live-site.ts) fetches the
// pages. Plan: plans/lane-18-live-site-check.md.
//
// The checks are about the rendered page, not the database, because the
// owner reviews the rendered site and every one of these was found there
// first (2026-12-24): a reviewer's note shown as a caveat, a sentence cut at
// an abbreviation, a row of table cells shown as a quote.

export interface Finding {
  page: string;
  kind: "error" | "warning";
  check: string;
  detail: string;
}

// Visible text: scripts, styles and tags removed, entities for the common
// punctuation decoded, whitespace collapsed.
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;|&#x22;|&#34;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&mdash;|&#8212;|&#x2014;/gi, "\u2014")
    .replace(/\s+/g, " ")
    .trim();
}

const around = (text: string, at: number, len: number) => text.slice(Math.max(0, at - 50), at + len + 50).trim();

// Text that means something broke or leaked. Each is an error.
const FORBIDDEN: { check: string; pattern: RegExp }[] = [
  { check: "broken value", pattern: /\bundefined\b|\bNaN\b|\[object Object\]|Invalid Date/ },
  { check: "placeholder left in", pattern: /\bTODO\b|lorem ipsum|\bTBD\b|\bPLACEHOLDER\b/i },
  { check: "note to the reviewer shown to readers", pattern: /before publishing|\bdry run\b|proposed earlier in this batch|did not find it word for word|\bCodex\b|pull request \d+/i },
  { check: "error page", pattern: /Application error|This page could not be found|Internal Server Error/i },
];

export function textFindings(page: string, html: string): Finding[] {
  const text = visibleText(html);
  const out: Finding[] = [];
  if (text.length < 200) out.push({ page, kind: "error", check: "empty page", detail: `only ${text.length} characters of text` });
  for (const f of FORBIDDEN) {
    const m = f.pattern.exec(text);
    if (m) out.push({ page, kind: "error", check: f.check, detail: around(text, m.index, m[0].length) });
  }
  return out;
}

// On a comparison table, a figure must link to a source. A figure cell is a
// table cell whose text starts with a number; "Not disclosed" and
// "Withheld" cells have none and need none. On the scoreboard the link is
// inside the figure's own cell (one row holds every operator, so a row-wide
// check would let one sourced cell cover for an unsourced one). On the
// fleet page each row is one operator and the link is in its own column.
const SOURCE_LINK = /<a\b[^>]*href="https?:\/\//i;
const isFigure = (cellHtml: string) => /^[\d][\d,.]*(\s|$)/.test(visibleText(cellHtml));

export function unsourcedFigures(page: string, html: string, scope: "cell" | "row"): Finding[] {
  const out: Finding[] = [];
  for (const row of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [...row[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    const rowSourced = SOURCE_LINK.test(row[1]);
    for (const cell of cells) {
      if (!isFigure(cell)) continue;
      const sourced = scope === "cell" ? SOURCE_LINK.test(cell) : rowSourced;
      if (!sourced) out.push({ page, kind: "error", check: "figure without a source link", detail: visibleText(cell).slice(0, 80) });
    }
  }
  return out;
}

// Things worth a look that are not wrong in themselves.
export function warnings(page: string, html: string): Finding[] {
  const text = visibleText(html);
  const out: Finding[] = [];
  const stale = (text.match(/May be out of date|No disclosure since/g) ?? []).length;
  if (stale > 0) out.push({ page, kind: "warning", check: "stale figures", detail: `${stale} marked as possibly out of date` });
  // Our own copy never uses one; a company's verbatim quote may.
  const dash = text.indexOf("\u2014");
  if (dash >= 0) out.push({ page, kind: "warning", check: "em dash (fine only inside a company's quote)", detail: around(text, dash, 1) });
  const iso = text.match(/\b20\d{2}-\d{2}-\d{2}\b/);
  if (iso) out.push({ page, kind: "warning", check: "raw date", detail: around(text, iso.index ?? 0, 10) });
  return out;
}

// Links to other pages of this site, as paths, in order, without repeats.
export function internalLinks(html: string): string[] {
  const seen = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*href="(\/[^"#?]*)[^"]*"/gi)) {
    const path = m[1].replace(/\/$/, "") || "/";
    if (path.startsWith("/admin") || path.startsWith("/_next") || path.startsWith("/api")) continue;
    seen.add(path);
  }
  return [...seen];
}

// Pages every run must visit. The rest are discovered from their links.
export const START_PAGES = ["/", "/fleet", "/cities", "/earnings", "/methodology", "/landscape", "/waymo"] as const;

export function checkPage(page: string, status: number, html: string): Finding[] {
  if (status !== 200) return [{ page, kind: "error", check: "page did not load", detail: `HTTP ${status}` }];
  const tables = page === "/" ? unsourcedFigures(page, html, "cell") : page === "/fleet" ? unsourcedFigures(page, html, "row") : [];
  return [...textFindings(page, html), ...tables, ...warnings(page, html)];
}

// A run that visited too little is a failure, not a clean result: a check
// that can pass while reading nothing is the mistake this repo has made
// before (16 green no-op runs, May to August 2026).
export function runFailed(findings: readonly Finding[], pagesVisited: number, minPages: number): boolean {
  return pagesVisited < minPages || findings.some((f) => f.kind === "error");
}

export function summarize(findings: readonly Finding[], pagesVisited: number): string {
  const errors = findings.filter((f) => f.kind === "error");
  const warns = findings.filter((f) => f.kind === "warning");
  const lines = [`Live site check: ${pagesVisited} pages, ${errors.length} problem(s), ${warns.length} note(s).`];
  for (const f of errors.slice(0, 15)) lines.push(`PROBLEM ${f.page}: ${f.check}: ${f.detail}`);
  if (errors.length > 15) lines.push(`and ${errors.length - 15} more`);
  for (const f of warns.slice(0, 8)) lines.push(`note ${f.page}: ${f.check}: ${f.detail}`);
  return lines.join("\n");
}
