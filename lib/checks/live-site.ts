// lib/checks/live-site.ts
// What a reader must never see on a public page. Pure: takes a page's HTML,
// returns findings. The script (scripts/check-live-site.ts) fetches the
// pages. Plan: plans/lane-18-live-site-check.md.
//
// The checks are about the rendered page, not the database, because the
// owner reviews the rendered site and every one of these was found there
// first (2026-12-24): a reviewer's note shown as a caveat, a sentence cut at
// an abbreviation, a row of table cells shown as a quote.

import { CSV_HEADER, REVENUE_BUILD_FILE } from "../waymo-revenue";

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
    .replace(/&ldquo;|&#8220;|&#x201c;/gi, "\u201c")
    .replace(/&rdquo;|&#8221;|&#x201d;/gi, "\u201d")
    .replace(/&lsquo;|&#8216;|&#x2018;/gi, "\u2018")
    .replace(/&rsquo;|&#8217;|&#x2019;/gi, "\u2019")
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
  { check: "note to the reviewer shown to readers", pattern: /before publishing|\bdry run\b|proposed earlier in this batch|did not find it word for word|\bCodex\b|pull request \d+|\bPromoted from the\b/i },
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

// A quotation that is not one. On this site a blockquote is a company's
// words. Two ways it has gone wrong on the live page: a row of table cells
// shown as a quote ("667,356 99,539 370,597"), and a sentence cut at a line
// break ("...Apollo Go, was selected as a"). The prose rule is the one the
// approval gate uses (lib/extraction/auto-publish.ts, readsAsProse),
// restated here so this file stays free of the extraction code.
const CUT_SHORT = /(?:,|\b(?:a|an|the|of|in|to|and|or|for|with|by|at|as|on|its|from|that|which|our|their|is|was|were|are))$/i;
function proseLike(text: string): boolean {
  const words = text.match(/[\p{L}][\p{L}'\u2019-]{1,}/gu) ?? [];
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  const digits = (text.match(/\d/g) ?? []).length;
  return words.length >= 5 && letters > digits;
}

// Three more shapes of a cut quote, each seen on /earnings on 2026-12-26
// and each passed by the rule above because it ends on a verb or a pronoun:
//   "...core urban areas of Guangzhou. Globally, we initiated"
//   "...Our Robotaxi fleet expanded to 1,975 vehicles 1 , as we"
//   "...ride-hailing services in Abu Dhabi with AutoGo, secured"
// A quote with no closing punctuation is cut if a full sentence came
// before its last one, or if it ends on a subject pronoun. A heading or a
// bullet ("Launched Cybercab into the Robotaxi fleet in Austin") has
// neither and passes. A comma within the last three words, followed only
// by lower-case words, is a maybe: "with AutoGo, secured" is cut, "buses,
// vans and sweepers" is not, and "in Austin, Texas" is not even a maybe.
// A maybe is a note, never a failure (Codex review, pull request 108).
const ABBREVIATED = /^(?:(?:[A-Za-z]\.)*[A-Za-z]|St|Mt|Ft|vs|v|Inc|Corp|Co|Ltd|No|Nos|approx|est|Mr|Mrs|Ms|Dr|Jr|Sr|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|etc|e\.g|i\.e)$/i;
function openEnded(text: string): string | null {
  const t = text.replace(/["\u201d\u2019')\]]+$/g, "").trim();
  return /[.!?:;]$/.test(t) || /\d$/.test(t) ? null : t;
}

export function cutMidSentence(text: string): boolean {
  const t = openEnded(text);
  if (t === null) return false;
  // A full stop before the last, unfinished stretch, unless the word it
  // closes is an abbreviation ("St. Louis", "vs. Prior Year", "U.S. cities":
  // Codex review, pull request 108).
  const stop = t.match(/(\S+)\.\s+[A-Z][^.!?]*$/);
  if (stop && /[a-z0-9)]$/.test(stop[1]) && !ABBREVIATED.test(stop[1])) return true;
  return /\b(?:we|it|they|i|he|she)$/i.test(t);
}

export function maybeCutAtComma(text: string): boolean {
  const t = openEnded(text);
  if (t === null || cutMidSentence(text)) return false;
  const tail = t.match(/,\s+(\S+(?:\s+\S+){0,2})$/)?.[1];
  return tail !== undefined && !/[A-Z]/.test(tail);
}

export function quoteFindings(page: string, html: string): Finding[] {
  const out: Finding[] = [];
  for (const m of html.matchAll(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi)) {
    const text = visibleText(m[1]).replace(/^["\u201c\u2018']+|["\u201d\u2019']+$/g, "").trim();
    if (text === "") continue;
    if (!proseLike(text)) out.push({ page, kind: "error", check: "table cells shown as a quote", detail: text.slice(0, 80) });
    else if (CUT_SHORT.test(text) || cutMidSentence(text)) out.push({ page, kind: "error", check: "quote cut short", detail: text.slice(-80) });
    else if (maybeCutAtComma(text)) out.push({ page, kind: "warning", check: "quote may be cut short", detail: text.slice(-80) });
  }
  return out;
}

// A sentence cut at an abbreviation: a run of text that ends on a count
// followed by "U.S." ("'Commercial service' in 15 U.S."), where a noun was
// plainly meant to follow.
export function cutAtAbbreviation(page: string, html: string): Finding[] {
  const out: Finding[] = [];
  const body = html.replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1>/gi, " ");
  for (const m of body.matchAll(/>([^<>]+)</g)) {
    const text = visibleText(m[1]);
    if (/\b\d[\d,]*\s+U\.S\.$/.test(text)) out.push({ page, kind: "error", check: "sentence cut at an abbreviation", detail: text.slice(-80) });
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
// "~2,000,000" and "7,000+" are figures too (lane 32): without the marks
// here, a rounded or floor figure with no source would pass unseen.
const isFigure = (cellHtml: string) => /^~?[\d][\d,.]*\+?(\s|$)/.test(visibleText(cellHtml));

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
  const stale = (text.match(/May be out of date|No disclosure since|\u00b7 old\b/g) ?? []).length;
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
export const START_PAGES = ["/", "/fleet", "/cities", "/earnings", "/methodology", "/landscape", "/waymo", "/waymo/financials", "/deep-dives", "/tesla", "/zoox", "/data", "/data/freshness", "/changelog"] as const;

// The data files (lane 38) are linked from /data, so the crawl reaches
// them. They are not pages: the page rules would misread them (every date
// in a file is a raw date, by design). They get their own rules instead:
// the file holds rows, no blank is written as a number, and no shown figure
// lacks its source. The same rule the scoreboard's cells are held to.
export function isDataFile(page: string): boolean {
  return /\.(?:csv|json)$/.test(page);
}

// One CSV document as records (RFC 4180: quoted fields, doubled quotes,
// line breaks inside quotes). Small on purpose; this file takes no imports.
function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || (ch === "\r" && text[i + 1] === "\n")) {
      if (ch === "\r") i++;
      row.push(field);
      out.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    out.push(row);
  }
  return out;
}

// The rules a row must meet, whichever file it came from. value is the
// number, or null for an empty cell; anything else is the raw text.
interface FileRow {
  label: string;
  status: string;
  value: number | null | string;
  sourceUrl: string;
  date: string;
}

function rowFindings(page: string, r: FileRow): Finding[] {
  const bad = (check: string, detail: string): Finding => ({ page, kind: "error", check, detail });
  const out: Finding[] = [];
  const shown = r.status === "figure" || r.status === "partial" || r.status === "authorized";
  if (!shown && r.status !== "not disclosed" && r.status !== "withheld") out.push(bad("a row has an unknown status", `${r.label} is "${r.status}"`));
  if (!shown && r.value !== null) out.push(bad("a blank cell holds a number", `${r.label} is "${r.status}" with value ${String(r.value)}`));
  if (shown && typeof r.value !== "number") out.push(bad("a figure row holds no number", r.label));
  if (shown && !/^https?:\/\/\S+$/.test(r.sourceUrl)) out.push(bad("figure without a source link", r.label));
  if (shown && !/^\d{4}-\d{2}-\d{2}$/.test(r.date)) out.push(bad("figure without a date", r.label));
  return out;
}

// The Waymo revenue build as a file. It is a model, not the record, so the
// scoreboard export's rules do not fit it. Its own: the header is the one
// the build writes, every row is whole, each period and count can be read,
// and revenue is rides times the fare, so the file agrees with itself.
export function revenueBuildFindings(page: string, body: string): Finding[] {
  const bad = (check: string, detail: string): Finding => ({ page, kind: "error", check, detail });
  const records = parseCsv(body).filter((r) => r.length > 1 || r[0] !== "");
  const header = records[0] ?? [];
  if (header.join(",") !== CSV_HEADER.join(",")) return [bad("model file has the wrong header", header.join(",").slice(0, 80))];
  // No rows is the honest file when fewer than two disclosures are on file.
  const col = (name: (typeof CSV_HEADER)[number]) => header.indexOf(name);
  const out: Finding[] = [];
  for (const [i, rec] of records.slice(1).entries()) {
    const label = rec[0] || `row ${i + 1}`;
    if (rec.length !== header.length) {
      out.push(bad("a row has the wrong number of fields", `row ${i + 1} has ${rec.length}, the header has ${header.length}`));
      continue;
    }
    const num = (name: (typeof CSV_HEADER)[number]) => (/^\d+(?:\.\d+)?$/.test(rec[col(name)]) ? Number(rec[col(name)]) : NaN);
    const [rides, pace, fare, revenue] = [num("paid_rides_model"), num("average_weekly_paid_rides_model"), num("fare_usd_assumption"), num("revenue_usd_model")];
    if (!/^Q[1-4] \d{4}$/.test(rec[col("quarter")])) out.push(bad("a model row names no quarter", label));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rec[col("covered_from")]) || !/^\d{4}-\d{2}-\d{2}$/.test(rec[col("covered_to")]) || rec[col("covered_from")] > rec[col("covered_to")]) out.push(bad("a model row has no readable period", label));
    if (rec[col("whole_quarter")] !== "yes" && rec[col("whole_quarter")] !== "no") out.push(bad("a model row does not say whether the quarter is whole", label));
    if (![rides, pace, fare, revenue].every((n) => Number.isFinite(n) && n > 0)) out.push(bad("a model row holds a value that is not a positive number", label));
    else if (Math.abs(revenue - rides * fare) > 0.005) out.push(bad("model revenue is not rides times the fare", `${label}: ${revenue} against ${rides} x ${fare}`));
  }
  return out;
}

export function dataFileFindings(page: string, body: string): Finding[] {
  const bad = (check: string, detail: string): Finding => ({ page, kind: "error", check, detail });
  if (/Application error|This page could not be found|Internal Server Error|<html\b/i.test(body.slice(0, 2000))) return [bad("data file is an error page", body.slice(0, 80))];
  if (page === REVENUE_BUILD_FILE) return revenueBuildFindings(page, body);
  if (page.endsWith(".csv")) {
    const records = parseCsv(body).filter((r) => r.length > 1 || r[0] !== "");
    if (records.length === 0 || !/^operator,operator_slug,measure,/.test(records[0].join(","))) return [bad("data file has no header row", (records[0] ?? []).join(",").slice(0, 80))];
    if (records.length < 2) return [bad("data file is empty", "a header and no rows")];
    const header = records[0];
    const col = (name: string) => header.indexOf(name);
    const needed = ["operator_slug", "measure", "status", "value", "source_url", "date"];
    const missing = needed.filter((n) => col(n) < 0);
    if (missing.length > 0) return [bad("data file is missing a column", missing.join(", "))];
    const out: Finding[] = [];
    for (const [i, rec] of records.slice(1).entries()) {
      if (rec.length !== header.length) {
        out.push(bad("a row has the wrong number of fields", `row ${i + 1} has ${rec.length}, the header has ${header.length}`));
        continue;
      }
      const raw = rec[col("value")];
      const value = raw === "" ? null : /^-?\d+(?:\.\d+)?$/.test(raw) ? Number(raw) : raw;
      out.push(...rowFindings(page, { label: `${rec[col("operator_slug")]}:${rec[col("measure")]}`, status: rec[col("status")], value, sourceUrl: rec[col("source_url")], date: rec[col("date")] }));
    }
    return out;
  }
  let doc: unknown;
  try {
    doc = JSON.parse(body);
  } catch {
    return [bad("data file is not valid JSON", body.slice(0, 80))];
  }
  const rows = (doc as { rows?: unknown }).rows;
  if (!Array.isArray(rows) || rows.length === 0) return [bad("data file is empty", "no rows")];
  const out: Finding[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const v = r.value;
    out.push(
      ...rowFindings(page, {
        label: `${String(r.operator_slug)}:${String(r.measure)}`,
        status: String(r.status),
        value: v === null || typeof v === "number" ? v : String(v),
        sourceUrl: String(r.source_url ?? ""),
        date: String(r.date ?? ""),
      }),
    );
  }
  return out;
}

// The files a crawler or a language model reads first (lane 39). No page
// links to them, so the crawl is given them by name. Each has one job, and
// each can go wrong without any page looking different.
export const MACHINE_FILES = ["/robots.txt", "/sitemap.xml", "/llms.txt", "/changelog/feed.xml"] as const;

export function isMachineFile(page: string): boolean {
  return (MACHINE_FILES as readonly string[]).includes(page);
}

// The Atom feed. A feed reader drops a feed it cannot parse without telling
// anyone, so the parts every reader needs are checked by name: the feed's
// own id, date and self link, and an id, a title and a date on each entry.
// An empty feed is valid (the log may have nothing in it yet).
function feedFindings(page: string, body: string): Finding[] {
  const bad = (check: string, detail: string): Finding => ({ page, kind: "error", check, detail });
  if (!body.startsWith("<?xml") || !body.includes('<feed xmlns="http://www.w3.org/2005/Atom">') || !body.trimEnd().endsWith("</feed>")) return [bad("feed is not an Atom document", body.slice(0, 80))];
  const entriesAt = body.indexOf("<entry>");
  const head = entriesAt < 0 ? body : body.slice(0, entriesAt);
  const stamp = /<updated>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z<\/updated>/;
  if (!/<id>[^<]+<\/id>/.test(head) || !/<title>[^<]+<\/title>/.test(head) || !stamp.test(head)) return [bad("feed has no id, title or date of its own", head.slice(0, 80))];
  if (!/<link rel="self" type="application\/atom\+xml" href="https:\/\/[^"]+\/changelog\/feed\.xml"\/>/.test(head)) return [bad("feed does not name its own address", head.slice(0, 80))];
  const entries = entriesAt < 0 ? [] : body.slice(entriesAt).split("<entry>").slice(1);
  const out: Finding[] = [];
  const ids = new Set<string>();
  entries.forEach((e, i) => {
    const id = e.match(/<id>([^<]+)<\/id>/)?.[1];
    if (!id || !/<title>[^<]+<\/title>/.test(e) || !stamp.test(e) || !e.includes("</entry>")) out.push(bad("feed entry is missing its id, title or date", `entry ${i + 1}`));
    else if (ids.has(id)) out.push(bad("feed entry id is repeated", id));
    if (id) ids.add(id);
    if (/localhost|\/admin|\/api\//.test(e.replace(/<summary[\s\S]*?<\/summary>/, ""))) out.push(bad("feed entry links to an address it should not", `entry ${i + 1}`));
  });
  if (out.length > 0) return out.slice(0, 5);
  return body.includes("\u2014") ? [{ page, kind: "warning", check: "em dash (fine only inside a company's quote)", detail: "in the changelog feed" }] : [];
}

export function machineFileFindings(page: string, body: string): Finding[] {
  const bad = (check: string, detail: string): Finding => ({ page, kind: "error", check, detail });
  if (/<html\b|Application error|This page could not be found/i.test(body.slice(0, 2000))) return [bad("file is an error page", body.slice(0, 80))];
  if (page === "/robots.txt") {
    if (!/^user-agent:/im.test(body)) return [bad("robots.txt has no rules", body.slice(0, 80))];
    const closed = /^disallow:\s*\/\s*$/im.test(body);
    const sitemap = /^sitemap:\s*https:\/\/\S+\/sitemap\.xml\s*$/im.test(body);
    // Three states. Before launch, since lane 78: agents may read and no
    // sitemap is named (the noindex marks keep the pages out of search
    // results). At launch: the same rules and the sitemap. Closed to every
    // crawler, the state before lane 78, is still understood. Closed while
    // naming a sitemap means the switch is half thrown.
    if (closed && sitemap) return [bad("robots.txt is neither open nor closed", "blocks everything and names a sitemap")];
    if (closed) return [{ page, kind: "warning", check: "site is closed to every crawler", detail: "robots.txt blocks every crawler, agents included" }];
    // A note until launch, so the run on launch day shows the switch moved.
    return sitemap ? [] : [{ page, kind: "warning", check: "site is closed to search engines", detail: "agents may read it; no sitemap is named and pages are marked noindex (expected until launch)" }];
  }
  if (page === "/sitemap.xml") {
    const locs = [...body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    if (!/<urlset\b/.test(body) || locs.length < 20) return [bad("sitemap is empty or short", `${locs.length} page(s) listed; at least 20 are expected`)];
    const off = locs.find((l) => !/^https:\/\/[^/]+\//.test(l) || /localhost|\/admin|\/api\//.test(l));
    return off ? [bad("sitemap lists an address it should not", off)] : [];
  }
  if (page === "/changelog/feed.xml") return feedFindings(page, body);
  if (!body.startsWith("# The Empty Seat") || !body.includes("/data/scoreboard.json") || !body.includes("/methodology")) return [bad("llms.txt is missing its title, the data file or the methodology", body.slice(0, 80))];
  return body.includes("\u2014") ? [{ page, kind: "warning", check: "em dash (fine only inside a company's quote)", detail: "in llms.txt" }] : [];
}

export function checkPage(page: string, status: number, html: string): Finding[] {
  if (status !== 200) return [{ page, kind: "error", check: "page did not load", detail: `HTTP ${status}` }];
  if (isDataFile(page)) return dataFileFindings(page, html);
  if (isMachineFile(page)) return machineFileFindings(page, html);
  const tables = page === "/" ? unsourcedFigures(page, html, "cell") : page === "/fleet" ? unsourcedFigures(page, html, "row") : [];
  return [...textFindings(page, html), ...quoteFindings(page, html), ...cutAtAbbreviation(page, html), ...tables, ...warnings(page, html)];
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

// --- The browser pass (lane 27) ----------------------------------------------
// The checks above read the HTML the server sends. A page can send good HTML
// and then fail in the browser: on 2026-12-26 /waymo showed the framework's
// "This page couldn't load" screen wherever WebGL was off, and this check
// had passed it. The browser pass loads a sample of pages in a real headless
// Chrome with WebGL off (the harsher case) and reads the page as it stands
// after its scripts have run.

// Chrome's flags: no GPU and no software fallback, so WebGL is unavailable;
// a fixed virtual time so slow scripts finish; print the final DOM.
export const CHROME_FLAGS = ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-software-rasterizer", "--hide-scrollbars", "--virtual-time-budget=10000", "--dump-dom"] as const;

// One page of every kind: each fixed page, then the first profile, city
// page and filing page the crawl found.
export function browserSample(seen: Iterable<string>): string[] {
  const all = [...seen];
  const first = (re: RegExp) => all.find((p) => re.test(p));
  const sample = [...START_PAGES, first(/^\/operators\/[^/]+$/), first(/^\/cities\/[^/]+$/), first(/^\/earnings\/[^/]+$/), first(/^\/milestones(\/|$)/)];
  return [...new Set(sample.filter((p): p is string => typeof p === "string"))];
}

const CRASH_SCREEN = /This page couldn(?:'|\u2019|&#x27;|&#39;|&rsquo;)t load|Application error: a client-side exception|Reload to try again, or go back/i;

export function browserFindings(page: string, dom: string): Finding[] {
  if (dom.trim() === "") return [{ page, kind: "error", check: "browser could not render the page", detail: "Chrome returned nothing" }];
  if (CRASH_SCREEN.test(dom)) return [{ page, kind: "error", check: "page crashes in a browser", detail: "the framework's error screen replaced the page after its scripts ran" }];
  const main = dom.match(/<main\b[\s\S]*<\/main>/i)?.[0] ?? "";
  const words = visibleText(main).split(/\s+/).filter(Boolean).length;
  if (words < 40) return [{ page, kind: "error", check: "page is empty in a browser", detail: `${words} word(s) of content after its scripts ran` }];
  return [];
}

// The browser pass ran properly only if every sampled page was rendered.
export function browserPassProblems(sampled: number, rendered: number): Finding[] {
  if (sampled === 0) return [{ page: "(browser pass)", kind: "error", check: "browser pass did not run", detail: "no page was sampled" }];
  if (rendered < sampled) return [{ page: "(browser pass)", kind: "error", check: "browser pass did not run", detail: `${sampled - rendered} of ${sampled} sampled pages could not be rendered` }];
  return [];
}
