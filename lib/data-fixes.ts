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
  | { op: "approve_proposal"; program: string; metric: string; value: number; as_of: string; why: string };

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

export function describeFix(f: FixOp): string {
  if (f.op === "set_program_summary") return `${f.program}: summary`;
  return `${f.program}: ${f.metric} ${f.value.toLocaleString("en-US")} as of ${f.as_of}${f.op === "approve_proposal" ? " (approve proposal)" : " (note)"}`;
}

// A run fails if any operation was refused: a fix that did not apply is a
// fact the owner was told would change and did not.
export function fixRunFailed(refused: number): boolean {
  return refused > 0;
}
