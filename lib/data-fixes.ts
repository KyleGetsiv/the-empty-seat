// lib/data-fixes.ts
// Owner-directed corrections to text on live rows, and owner-directed
// approval of a pending proposal, described in a reviewed file under
// data/fixes/. Pure: validation and the decision for one row. The script
// (scripts/apply-data-fixes.ts) does the reading and writing.
//
// Every operation names the row by its facts and says what it expects to
// find there. If the row is missing, is not the only match, or no longer
// holds the expected text, nothing is written for that operation and the
// run fails. A fix can change a note or a summary. It cannot change a
// value, a date, a tier or a source.

export type FixOp =
  | { op: "set_metric_note"; program: string; metric: string; value: number; as_of: string; expect_contains: string; new_note: string; why: string }
  | { op: "set_program_summary"; program: string; expect_contains: string; new_summary: string; why: string }
  | { op: "approve_proposal"; program: string; metric: string; value: number; as_of: string; why: string }
  | { op: "complete_mention_quote"; program: string; quote_ends_with: string; why: string };

export interface FixFile {
  approved_by_owner_on: string;
  note: string;
  fixes: FixOp[];
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, min: number): v is string => typeof v === "string" && v.trim().length >= min;

export function fixProblems(f: unknown): string[] {
  const p: string[] = [];
  const o = (f ?? {}) as Record<string, unknown>;
  const need = (ok: boolean, msg: string) => {
    if (!ok) p.push(msg);
  };
  need(text(o.program, 2), "program is required");
  need(text(o.why, 20), "why must say, in a sentence, what is wrong and who decided");
  if (o.op === "set_metric_note" || o.op === "approve_proposal") {
    need(text(o.metric, 2), "metric is required");
    need(typeof o.value === "number" && Number.isFinite(o.value) && o.value > 0, "value must be a positive number");
    need(typeof o.as_of === "string" && ISO.test(o.as_of), "as_of must be YYYY-MM-DD");
  }
  if (o.op === "set_metric_note") {
    need(text(o.expect_contains, 12), "expect_contains must quote at least 12 characters of the note being replaced");
    need(text(o.new_note, 20), "new_note is required");
  } else if (o.op === "set_program_summary") {
    need(text(o.expect_contains, 12), "expect_contains must quote at least 12 characters of the summary being replaced");
    need(text(o.new_summary, 20), "new_summary is required");
  } else if (o.op === "complete_mention_quote") {
    need(text(o.quote_ends_with, 40), "quote_ends_with must be the last 40 or more characters of the quote as it is stored");
    need(typeof o.quote_ends_with !== "string" || !/[%_\\]/.test(o.quote_ends_with), "quote_ends_with cannot contain %, _ or a backslash");
  } else if (o.op !== "approve_proposal") {
    p.push(`unknown op ${JSON.stringify(o.op)}`);
  }
  for (const k of ["new_note", "new_summary"]) {
    const v = o[k];
    if (typeof v === "string") {
      need(!v.includes("\u2014"), `${k} has an em dash`);
      need(!/\b(TODO|before publishing|dry run|this batch|proposed earlier)\b/i.test(v), `${k} reads as a note to the reviewer, not to a reader`);
    }
  }
  return p;
}

export function fileProblems(file: unknown): string[] {
  const o = (file ?? {}) as Record<string, unknown>;
  const p: string[] = [];
  if (typeof o.approved_by_owner_on !== "string" || !ISO.test(o.approved_by_owner_on)) p.push("approved_by_owner_on must be the date of the owner's yes, YYYY-MM-DD");
  if (!text(o.note, 20)) p.push("note is required");
  if (!Array.isArray(o.fixes) || o.fixes.length === 0) return [...p, "fixes must be a non-empty list"];
  o.fixes.forEach((f, i) => fixProblems(f).forEach((m) => p.push(`fix ${i + 1}: ${m}`)));
  return p;
}

export type TextDecision = { action: "write"; before: string } | { action: "already" } | { action: "refuse"; reason: string };

// What to do with one text field, given the rows that matched.
export function decideText(rows: readonly { current: string | null }[], expectContains: string, next: string): TextDecision {
  if (rows.length === 0) return { action: "refuse", reason: "no row matches" };
  if (rows.length > 1) return { action: "refuse", reason: `${rows.length} rows match; a fix must name exactly one` };
  const current = rows[0].current ?? "";
  if (current === next) return { action: "already" };
  if (!current.includes(expectContains)) return { action: "refuse", reason: "the row no longer holds the expected text; someone has edited it since this fix was written" };
  return { action: "write", before: current };
}

// --- completing a quote that was cut at a line break ------------------------
//
// Before lane 15 the model read line-wrapped filings one line at a time, and
// some approved quotes stop mid-sentence ("...vehicles as of September 30,").
// A re-read never touches a quote a person approved or a figure rests on.
// This finishes such a quote from the stored document itself: the same
// start, continued to the end of its sentence, in the document's own words.
// Nobody types the new text, so it cannot drift from the source, and it is
// verified against the stored lines like any other quote.

const collapse = (t: string) => t.replace(/\s+/g, " ").trim();
const SENTENCE_END = /[.!?\u3002]["'\u201d\u2019)\]]*(?=\s|$)/g;
const MAX_ADDED = 600;
const ABBREVIATION = /(?:\b(?:[A-Za-z]\.)+[A-Za-z]|\b(?:Inc|Corp|Co|Ltd|St|No|vs|approx|est|Mr|Ms|Dr))$/;

export type Completion = { ok: true; quote: string } | { ok: false; reason: string };

// lines: the document's stored passages, in order, as plain text.
export function completeQuote(current: string, lines: readonly string[], maxSpan: number): Completion {
  const want = collapse(current);
  if (want.length < 30) return { ok: false, reason: "the stored quote is too short to locate safely" };
  const hits: string[] = [];
  let problem: string | null = null;
  for (let i = 0; i < lines.length; i++) {
    const firstLine = collapse(lines[i]).length;
    const window = collapse(lines.slice(i, Math.min(lines.length, i + maxSpan)).join(" "));
    // Every place the quote starts within this line, not only the first:
    // the same words can open two sentences of one paragraph.
    for (let start = window.indexOf(want); start >= 0 && start < firstLine; start = window.indexOf(want, start + 1)) {
      const tail = window.slice(start + want.length);
      // Already ends a sentence? Then there is nothing to complete.
      if (/[.!?\u3002]["'\u201d\u2019)\]]*$/.test(want) && (tail === "" || /^\s/.test(tail))) return { ok: false, reason: "the quote already ends a sentence" };
      SENTENCE_END.lastIndex = 0;
      let end = SENTENCE_END.exec(tail);
      // A full stop that closes an abbreviation ("U.S.", "Inc.") is not the end.
      while (end && end[0].startsWith(".") && ABBREVIATION.test(tail.slice(0, end.index))) end = SENTENCE_END.exec(tail);
      if (!end) {
        problem = "no end of sentence within the lines a quote may span";
        continue;
      }
      const added = tail.slice(0, end.index + end[0].length);
      if (added.length > MAX_ADDED) {
        problem = "the rest of the sentence is too long to add safely";
        continue;
      }
      hits.push(want + added);
    }
  }
  // One place could not be completed: refuse outright, since that place may
  // be the one the quote came from.
  if (problem) return { ok: false, reason: problem };
  const distinct = [...new Set(hits)];
  if (distinct.length === 0) return { ok: false, reason: "the stored quote was not found in the stored document" };
  if (distinct.length > 1) return { ok: false, reason: "the stored quote appears in more than one place with different endings" };
  return { ok: true, quote: distinct[0] };
}

export function describeFix(f: FixOp): string {
  if (f.op === "set_program_summary") return `${f.program}: summary`;
  if (f.op === "complete_mention_quote") return `${f.program}: complete the quote ending "${f.quote_ends_with.slice(-40)}"`;
  return `${f.program}: ${f.metric} ${f.value.toLocaleString("en-US")} as of ${f.as_of}${f.op === "approve_proposal" ? " (approve proposal)" : " (note)"}`;
}

// A run fails if any operation was refused: a fix that did not apply is a
// fact the owner was told would change and did not.
export function fixRunFailed(refused: number): boolean {
  return refused > 0;
}
