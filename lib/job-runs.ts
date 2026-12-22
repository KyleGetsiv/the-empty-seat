// lib/job-runs.ts
// The heartbeat: every scheduled job records that it ran, what it fetched
// and how it ended, in job_runs (migration 0014).
// Spec: plans/lane-5-heartbeat-health-inbox.md, part A.
//
// Rule one: the heartbeat must never be the reason a job did not run. If the
// row cannot be written, the job runs anyway and the write failure goes to
// the log and to Slack.

import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import { notifySlack } from "@/lib/notify";
import type { CpucScrapeResult } from "@/lib/scrapers/cpuc";
import type { EdgarScrapeResult } from "@/lib/scrapers/sec-edgar";
import type { TranscriptScrapeResult } from "@/lib/scrapers/transcripts";
import type { RunResult } from "@/lib/extraction/run";

export interface RunOutcome {
  rowsFetched: number;
  rowsChanged: number;
  // A short line for the health page.
  detail?: string;
  // Set when fetching zero rows is the right result for this run, with the
  // reason (a quarter not yet due, nothing pending). Without it a run that
  // fetched nothing is `empty`, never `ok`.
  zeroExpected?: string;
  // Set when the job completed without throwing but did not do its work
  // (it counted errors). The run is recorded as `failed`.
  failed?: string;
}

export type FinishedStatus = "ok" | "empty" | "failed";

export function statusForOutcome(o: RunOutcome): FinishedStatus {
  if (o.failed) return "failed";
  if (o.rowsFetched > 0) return "ok";
  return o.zeroExpected ? "ok" : "empty";
}

const DETAIL_MAX = 500;

export function detailForOutcome(o: RunOutcome): string | null {
  const parts = [o.failed, o.rowsFetched === 0 ? o.zeroExpected : undefined, o.detail].filter(Boolean);
  return parts.length === 0 ? null : parts.join(" ").slice(0, DETAIL_MAX);
}

export interface JobRunStore {
  // Returns the new row's id.
  start(job: string, startedAt: string): Promise<string>;
  finish(
    id: string,
    patch: { status: FinishedStatus; finished_at: string; rows_fetched: number | null; rows_changed: number | null; detail: string | null },
  ): Promise<void>;
}

// Service-role client: job_runs has no anon access. Only ever constructed
// in scheduled jobs (GitHub Actions), never in a browser bundle.
export function createJobRunStore(): JobRunStore {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  const client = createClient<Database>(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  return {
    async start(job, startedAt) {
      const { data, error } = await client.from("job_runs").insert({ job, started_at: startedAt, status: "running" }).select("id").single();
      if (error || !data) throw new Error(error?.message ?? "insert returned no row");
      return data.id;
    },
    async finish(id, patch) {
      // .select() so an update that matched no row is an error, not a quiet success.
      const { data, error } = await client.from("job_runs").update(patch).eq("id", id).select("id");
      if (error) throw new Error(error.message);
      if (!data || data.length === 0) throw new Error(`no job_runs row with id ${id}`);
    },
  };
}

export interface RecordRunDeps {
  // A factory, so that failing to build the store (missing credentials) is
  // handled like any other heartbeat failure.
  store?: () => JobRunStore;
  notify?: (message: string, level: "info" | "warn" | "error") => Promise<void>;
  now?: () => Date;
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Wraps one run of a job. fn returns its counts plus whatever the caller
// wants back in `value`. If fn throws, the row is finished as `failed` and
// the error is rethrown unchanged.
export async function recordRun<T>(
  job: string,
  fn: () => Promise<RunOutcome & { value: T }>,
  deps: RecordRunDeps = {},
): Promise<T> {
  const notify = deps.notify ?? notifySlack;
  const now = deps.now ?? (() => new Date());

  const heartbeatProblem = async (what: string, err: unknown) => {
    const msg = `Heartbeat for ${job} could not be ${what}: ${message(err)}. The job itself is unaffected, but the health page will not show this run.`;
    console.error(`[job-runs] ${msg}`);
    try {
      await notify(msg, "warn");
    } catch (notifyErr) {
      console.error(`[job-runs] and the alert could not be sent: ${message(notifyErr)}`);
    }
  };

  let store: JobRunStore | null = null;
  let id: string | null = null;
  try {
    store = (deps.store ?? createJobRunStore)();
    id = await store.start(job, now().toISOString());
  } catch (err) {
    await heartbeatProblem("started", err);
  }

  const finish = async (status: FinishedStatus, rowsFetched: number | null, rowsChanged: number | null, detail: string | null) => {
    if (!store || !id) return;
    try {
      await store.finish(id, { status, finished_at: now().toISOString(), rows_fetched: rowsFetched, rows_changed: rowsChanged, detail });
    } catch (err) {
      await heartbeatProblem("finished", err);
    }
  };

  let outcome: RunOutcome & { value: T };
  try {
    outcome = await fn();
  } catch (err) {
    await finish("failed", null, null, message(err).slice(0, DETAIL_MAX));
    throw err;
  }
  await finish(statusForOutcome(outcome), outcome.rowsFetched, outcome.rowsChanged, detailForOutcome(outcome));
  return outcome.value;
}

// ---------------------------------------------------------------------------
// What each existing job's result means as a heartbeat. Pure, so the "is
// zero expected" decisions are tested rather than buried in entry scripts.
// ---------------------------------------------------------------------------

// Fetched: quarterly filings read from CPUC (deployment and pilot).
export function cpucOutcome(r: CpucScrapeResult): RunOutcome {
  const fetched = r.inserted + r.updated + r.unchanged + r.pilot.inserted + r.pilot.updated + r.pilot.unchanged;
  const changed = r.inserted + r.updated + r.pilot.inserted + r.pilot.updated;
  return {
    rowsFetched: fetched,
    rowsChanged: changed,
    detail: `${fetched} quarterly filings read, ${changed} new or changed.`,
    failed: r.errors > 0 ? `${r.errors} error(s).` : undefined,
    // Zero is expected only while CPUC has posted nothing new and nothing is
    // overdue. An overdue quarter with nothing fetched is exactly the silent
    // failure this exists to catch.
    zeroExpected:
      r.notYetPosted.length > 0 && r.overdue.length === 0
        ? `Nothing to read: CPUC has not posted ${r.notYetPosted.join(", ")} yet, within its normal lag.`
        : undefined,
  };
}

// Fetched: tracked filings listed by the SEC index. The index always lists
// past filings, so zero means the source returned nothing; never expected.
export function edgarOutcome(r: EdgarScrapeResult): RunOutcome {
  return {
    rowsFetched: r.checked,
    rowsChanged: r.created,
    detail: `${r.checked} tracked filings listed, ${r.created} new.`,
    failed: r.errors > 0 ? `${r.errors} error(s).` : undefined,
  };
}

// Fetched: transcripts found. Zero is expected only when every expected
// call is already in the database, so nothing was asked for.
export function transcriptOutcome(r: TranscriptScrapeResult): RunOutcome {
  return {
    rowsFetched: r.found,
    rowsChanged: r.created,
    detail: `${r.probed} requests, ${r.found} transcripts found, ${r.created} new, ${r.skipped_existing} already on file.`,
    failed: r.errors > 0 ? `${r.errors} error(s).` : undefined,
    zeroExpected: r.probed === 0 && r.skipped_existing > 0 ? "Nothing to fetch: every expected call is already on file." : undefined,
  };
}

// Fetched: events picked up. Changed: mentions written for review. An empty
// queue is the normal state of an hourly job.
export function extractionOutcome(r: RunResult): RunOutcome {
  const extracted = r.processed.filter((p) => p.status === "extracted");
  const failedDocs = r.processed.filter((p) => p.status === "failed").length;
  return {
    rowsFetched: r.processed.length,
    rowsChanged: extracted.reduce((s, p) => s + p.mentions, 0),
    detail:
      `${r.processed.length} document(s) picked up, ${extracted.length} extracted` +
      (failedDocs > 0 ? `, ${failedDocs} failed to extract` : "") +
      `, ${r.remaining_pending} still pending.`,
    // A document that fails to extract is recorded on its own row and does
    // not fail the run (see scripts/run-extraction.ts). A fatal does.
    failed: r.fatal,
    zeroExpected: r.processed.length === 0 && !r.fatal ? "Nothing pending." : undefined,
  };
}
