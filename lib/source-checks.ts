// lib/source-checks.ts
// The public data-freshness page: when each outside source was last read
// successfully, and whether that is within its schedule. Pure: no database,
// no clock; `now` is a parameter. Spec: plans/lane-51-freshness.md.
//
// The jobs, their schedules and how many quiet runs each is allowed come
// from JOB_EXPECTATIONS, the list /admin/health already uses. There is one
// list of jobs on this site. This file adds only the words a reader sees.

import type { JobExpectation } from "./job-health";

// One row of public_source_checks() (migration 0026). The function returns
// nothing else from job_runs, by design: no detail text, no counts, no failures.
export interface SourceCheckRow {
  job: string;
  last_success_at: string | null;
  first_run_at: string | null;
}

// What a reader is told about each job. A job in JOB_EXPECTATIONS with no
// entry here fails a test, so a new job cannot be left off the page.
export const SOURCE_WORDS: Record<string, { source: string; gives: string; schedule: string; newestLabel: string | null }> = {
  "scrape-cpuc": {
    source: "California Public Utilities Commission, quarterly reports",
    gives: "Trips and miles in California, for Waymo and Zoox.",
    schedule: "Weekly",
    newestLabel: "Newest quarter on file",
  },
  "scrape-edgar": {
    source: "SEC filings",
    gives: "Earnings releases and quarterly and annual reports of the companies on the earnings page.",
    schedule: "Daily",
    newestLabel: "Newest filing on file",
  },
  "scrape-transcripts": {
    source: "Earnings call transcripts",
    gives: "What was said about robotaxis on earnings calls.",
    schedule: "Weekly",
    newestLabel: "Newest call on file",
  },
  "extract-earnings": {
    source: "Reading of filings and calls",
    gives: "Quotes about robotaxis found in each new document, checked word for word.",
    schedule: "Daily",
    newestLabel: null,
  },
  "scrape-txdmv": {
    source: "Texas Department of Motor Vehicles, authorization reports",
    gives: "Vehicles each company has authorized in Texas.",
    schedule: "Twice a week",
    newestLabel: "Newest report on file",
  },
};

export type SourceState =
  // A successful read inside the time its schedule allows.
  | "current"
  // The last successful read is older than its schedule allows.
  | "late"
  // No successful read yet, and the job's log is younger than its limit:
  // it has not had the time in which a success is due. Seen live on the
  // first day (2026-12-28): the transcripts job had run once since the log
  // began, found no new call, and the page said "no successful read on
  // record" beside a newest call of Oct 29. True, and it read as broken.
  // /admin/health calls the same job healthy; so does this.
  | "waiting"
  // No successful read on record, and the log is old enough that one was due.
  | "never";

export interface SourceLine {
  job: string;
  source: string;
  gives: string;
  schedule: string;
  state: SourceState;
  // ISO time of the last successful read, or null.
  lastSuccess: string | null;
  // Whole days from the last successful read to now.
  daysSince: number | null;
  // When the job's log begins: its first run on record. Shown for a source
  // that is waiting, so the reader can see how young the log is.
  logSince: string | null;
  // How many days may pass before the source counts as late.
  lateAfterDays: number;
  newestLabel: string | null;
  // The newest record from this source, as the page writes it, or null.
  newest: string | null;
}

const HOUR_MS = 3_600_000;

// How long after a successful read a source is still current. A job is
// allowed some runs that find nothing (most weeks have no earnings call), so
// its window is its schedule times one more than that allowance: the same
// tolerance /admin/health gives it. Without this, a healthy weekly job that
// found nothing new for a month would read as broken.
export function lateAfterHours(e: Pick<JobExpectation, "cadenceHours" | "toleratedEmptyRuns">): number {
  return e.cadenceHours * (e.toleratedEmptyRuns + 1);
}

export function sourceLines(
  rows: readonly SourceCheckRow[],
  expectations: readonly JobExpectation[],
  now: Date,
  newest: Readonly<Record<string, string | null>> = {},
): SourceLine[] {
  const byJob = new Map(rows.map((r) => [r.job, r]));
  return expectations.map((e) => {
    const words = SOURCE_WORDS[e.job];
    if (!words) throw new Error(`source-checks: no public wording for job "${e.job}"`);
    const last = byJob.get(e.job)?.last_success_at ?? null;
    const at = last === null ? NaN : Date.parse(last);
    const lateAfter = lateAfterHours(e);
    // A time that cannot be read, or one in the future, is not a successful read on record.
    const usable = Number.isFinite(at) && at <= now.getTime();
    const hours = usable ? (now.getTime() - at) / HOUR_MS : null;
    const first = byJob.get(e.job)?.first_run_at ?? null;
    const firstAt = first === null ? NaN : Date.parse(first);
    const logHours = Number.isFinite(firstAt) && firstAt <= now.getTime() ? (now.getTime() - firstAt) / HOUR_MS : null;
    const state: SourceState = hours !== null ? (hours > lateAfter ? "late" : "current") : logHours !== null && logHours <= lateAfter ? "waiting" : "never";
    return {
      job: e.job,
      source: words.source,
      gives: words.gives,
      schedule: words.schedule,
      state,
      lastSuccess: usable ? last : null,
      daysSince: hours === null ? null : Math.floor(hours / 24),
      logSince: logHours === null ? null : first,
      lateAfterDays: Math.ceil(lateAfter / 24),
      newestLabel: words.newestLabel,
      newest: newest[e.job] ?? null,
    };
  });
}

// --- how the page writes it ---------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// A day in UTC, as the changelog writes its days.
export function checkDay(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const countWord = (n: number): string => WORDS[n] ?? String(n);

// The first sentences of the page, computed from the lines.
export function freshnessTakeaway(lines: readonly SourceLine[]): string {
  const total = lines.length;
  if (total === 0) return "No scheduled source is on record.";
  const current = lines.filter((l) => l.state === "current").length;
  const late = lines.filter((l) => l.state === "late");
  const never = lines.filter((l) => l.state === "never");
  const waiting = lines.filter((l) => l.state === "waiting");
  const first = current === total ? `All ${countWord(total)} scheduled sources were read successfully within their schedule.` : `${current === 0 ? "None" : `${countWord(current)[0].toUpperCase()}${countWord(current).slice(1)}`} of ${countWord(total)} scheduled sources ${current === 1 ? "was" : "were"} read successfully within ${current === 1 ? "its" : "their"} schedule.`;
  const parts: string[] = [];
  if (late.length > 0) parts.push(`${countWord(late.length)} ${late.length === 1 ? "is" : "are"} late`);
  if (never.length > 0) parts.push(`${countWord(never.length)} ${never.length === 1 ? "has" : "have"} no successful read on record`);
  if (waiting.length > 0) parts.push(`${countWord(waiting.length)} ${waiting.length === 1 ? "has" : "have"} none yet and ${waiting.length === 1 ? "is" : "are"} inside ${waiting.length === 1 ? "its" : "their"} limit`);
  if (parts.length === 0) return first;
  const second = parts.length <= 2 ? parts.join(" and ") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
  return `${first} ${second[0].toUpperCase()}${second.slice(1)}.`;
}

// What the "last successful read" cell says for a line.
export function lastReadText(l: SourceLine): string {
  if (l.state === "waiting" && l.logSince !== null) return `None yet. Its log began on ${checkDay(l.logSince)}, and its limit is ${l.lateAfterDays} days`;
  if (l.state === "never" || l.lastSuccess === null) return "No successful read on record";
  const day = checkDay(l.lastSuccess);
  if (l.state === "late") return `${day}. Late: no successful read in ${l.daysSince} days, and ${l.lateAfterDays} is its limit`;
  return day;
}
