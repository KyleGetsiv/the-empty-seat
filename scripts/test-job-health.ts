// scripts/test-job-health.ts
// Offline tests for the job heartbeat (plans/lane-5-heartbeat-health-inbox.md,
// part A). Fixtures only: no database, no network, no clock.
// Run with: npx tsx scripts/test-job-health.ts

import { strict as assert } from "assert";
import { assessJobs, JOB_EXPECTATIONS, unhealthySummary, type JobExpectation, type JobRun } from "@/lib/job-health";
import { runExtraction } from "@/lib/extraction/run";
import {
  cpucOutcome,
  detailForOutcome,
  edgarOutcome,
  extractionOutcome,
  recordRun,
  statusForOutcome,
  transcriptOutcome,
  type JobRunStore,
} from "@/lib/job-runs";

let failures = 0;
async function test(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`ok    ${name}`);
  } catch (err) {
    failures++;
    console.error(`FAIL  ${name}\n      ${err instanceof Error ? err.message : err}`);
  }
}

const NOW = new Date("2026-12-22T12:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000).toISOString();
const EXP: JobExpectation[] = [{ job: "daily", label: "Daily job", cadenceHours: 36, toleratedEmptyRuns: 2, timeoutHours: 2 }];
const run = (status: string, startedHoursAgo: number, over: Partial<JobRun> = {}): JobRun => ({
  job: "daily",
  started_at: hoursAgo(startedHoursAgo),
  finished_at: status === "running" ? null : hoursAgo(startedHoursAgo - 0.1),
  status,
  rows_fetched: status === "ok" ? 5 : 0,
  rows_changed: 0,
  detail: null,
  ...over,
});
const one = (runs: JobRun[], heartbeatSince: string | null = null) => assessJobs(runs, EXP, NOW, heartbeatSince).jobs[0];

function fakeStore() {
  const calls: { op: string; args: unknown[] }[] = [];
  const store: JobRunStore = {
    async start(job, startedAt) {
      calls.push({ op: "start", args: [job, startedAt] });
      return "row-1";
    },
    async finish(id, patch) {
      calls.push({ op: "finish", args: [id, patch] });
    },
  };
  return { store, calls };
}
const quiet = async () => {};

async function main() {
  // --- assessJobs ---------------------------------------------------------

  await test("a job that ran on schedule and fetched rows is healthy", () => {
    const j = one([run("ok", 3), run("ok", 27)]);
    assert.equal(j.status, "healthy");
    assert.equal(j.neverRun, false);
    assert.equal(j.lastSuccess?.started_at, hoursAgo(3));
  });

  await test("a job with no run inside its cadence is late", () => {
    assert.equal(one([run("ok", 37)]).status, "late");
    assert.equal(one([run("ok", 35)]).status, "healthy");
  });

  await test("a job with no rows at all is late and marked never run", () => {
    const j = one([]);
    assert.equal(j.status, "late");
    assert.equal(j.neverRun, true);
    assert.equal(j.inFirstRunGrace, false);
    assert.equal(j.lastRun, null);
  });

  await test("two tolerated empties are healthy; a third is an empty streak", () => {
    assert.equal(one([run("empty", 1), run("empty", 25), run("ok", 49)]).status, "healthy");
    const j = one([run("empty", 1), run("empty", 25), run("empty", 49), run("ok", 73)]);
    assert.equal(j.status, "empty_streak");
    assert.equal(j.emptyStreak, 3);
  });

  await test("an ok run breaks an empty streak", () => {
    const j = one([run("empty", 1), run("empty", 25), run("ok", 49), run("empty", 73), run("empty", 97)]);
    assert.equal(j.status, "healthy");
    assert.equal(j.emptyStreak, 2);
  });

  await test("a latest failed run is failing, and the reason carries its detail", () => {
    const j = one([run("failed", 1, { detail: "2 error(s)." }), run("ok", 25)]);
    assert.equal(j.status, "failing");
    assert.match(j.reason, /2 error\(s\)/);
  });

  await test("a failure followed by a good run is healthy again", () => {
    assert.equal(one([run("ok", 1), run("failed", 25)]).status, "healthy");
  });

  await test("a running row older than the timeout is failing", () => {
    assert.equal(one([run("running", 3), run("ok", 27)]).status, "failing");
  });

  await test("a running row inside the timeout is judged on the last finished run", () => {
    assert.equal(one([run("running", 1), run("ok", 25)]).status, "healthy");
    assert.equal(one([run("running", 1), run("failed", 25)]).status, "failing");
  });

  await test("an old orphaned running row followed by good runs is history, not a failure", () => {
    assert.equal(one([run("ok", 1), run("running", 25), run("ok", 49)]).status, "healthy");
  });

  await test("failing outranks late", () => {
    assert.equal(one([run("failed", 100)]).status, "failing");
  });

  await test("an unrecognized status is not read as healthy", () => {
    assert.equal(one([run("weird", 1)]).status, "failing");
  });

  await test("an unknown job in the data is reported", () => {
    const a = assessJobs([run("ok", 1), run("ok", 1, { job: "renamed-job" }), run("ok", 2, { job: "renamed-job" })], EXP, NOW);
    assert.deepEqual(a.unknownJobs, ["renamed-job"]);
    assert.match(unhealthySummary(a) ?? "", /renamed-job/);
  });

  await test("never run inside the first-run grace is shown as never run but not alerted", () => {
    // The heartbeat began 10 hours ago; this job's cadence is 36 hours.
    const a = assessJobs([], EXP, NOW, hoursAgo(10));
    assert.equal(a.jobs[0].neverRun, true);
    assert.equal(a.jobs[0].status, "late");
    assert.equal(a.jobs[0].inFirstRunGrace, true);
    assert.equal(unhealthySummary(a), null);
  });

  await test("never run after the grace has passed is alerted", () => {
    const a = assessJobs([], EXP, NOW, hoursAgo(40));
    assert.equal(a.jobs[0].inFirstRunGrace, false);
    assert.match(unhealthySummary(a) ?? "", /Never run/);
  });

  await test("an empty job_runs table gives no grace: every job is alerted", () => {
    const a = assessJobs([], JOB_EXPECTATIONS, NOW, null);
    assert.ok(a.jobs.every((j) => j.neverRun && !j.inFirstRunGrace));
    // Every job on the list, however many there are (five since the Texas DMV reader, lane 36).
    assert.ok(JOB_EXPECTATIONS.length >= 5);
    assert.ok((unhealthySummary(a) ?? "").includes(`${JOB_EXPECTATIONS.length} of ${JOB_EXPECTATIONS.length}`));
  });

  await test("the summary is silent when everything is healthy and names each job that is not", () => {
    assert.equal(unhealthySummary(assessJobs([run("ok", 1)], EXP, NOW)), null);
    const s = unhealthySummary(assessJobs([run("failed", 1)], EXP, NOW));
    assert.match(s ?? "", /1 of 1 scheduled jobs need attention/);
    assert.match(s ?? "", /Daily job \(daily\): failing/);
  });

  await test("every scheduled workflow has an expectation, under its file name", async () => {
    const { readdirSync, readFileSync } = await import("fs");
    const scheduled = readdirSync(".github/workflows")
      .filter((f) => /^\s+schedule:/m.test(readFileSync(`.github/workflows/${f}`, "utf8")))
      .map((f) => f.replace(/\.yml$/, ""))
      .sort();
    assert.deepEqual(JOB_EXPECTATIONS.map((e) => e.job).sort(), scheduled);
  });

  await test("each entry script records under the job name the expectations use", async () => {
    const { readFileSync } = await import("fs");
    const pairs: [string, string][] = [
      ["scripts/run-scraper-cpuc.ts", "scrape-cpuc"],
      ["scripts/run-scraper-edgar.ts", "scrape-edgar"],
      ["scripts/run-scraper-transcripts.ts", "scrape-transcripts"],
      ["scripts/run-extraction.ts", "extract-earnings"],
    ];
    for (const [file, job] of pairs) {
      assert.ok(readFileSync(file, "utf8").includes(`recordRun("${job}"`), `${file} must call recordRun("${job}")`);
      assert.ok(JOB_EXPECTATIONS.some((e) => e.job === job), `${job} has no expectation`);
    }
  });

  // --- recordRun ----------------------------------------------------------

  await test("recordRun starts a running row and finishes it ok with the counts", async () => {
    const { store, calls } = fakeStore();
    const value = await recordRun("j", async () => ({ rowsFetched: 4, rowsChanged: 1, detail: "four read", value: "result" }), {
      store: () => store,
      notify: quiet,
      now: () => NOW,
    });
    assert.equal(value, "result");
    assert.deepEqual(calls[0], { op: "start", args: ["j", NOW.toISOString()] });
    assert.deepEqual(calls[1].args, ["row-1", { status: "ok", finished_at: NOW.toISOString(), rows_fetched: 4, rows_changed: 1, detail: "four read" }]);
  });

  await test("a run that fetched zero rows is empty, not ok", async () => {
    const { store, calls } = fakeStore();
    await recordRun("j", async () => ({ rowsFetched: 0, rowsChanged: 0, value: null }), { store: () => store, notify: quiet });
    assert.equal((calls[1].args[1] as { status: string }).status, "empty");
  });

  await test("zero rows is ok only when the job says why zero is expected", async () => {
    const { store, calls } = fakeStore();
    await recordRun("j", async () => ({ rowsFetched: 0, rowsChanged: 0, zeroExpected: "Quarter not due.", value: null }), {
      store: () => store,
      notify: quiet,
    });
    const patch = calls[1].args[1] as { status: string; detail: string };
    assert.equal(patch.status, "ok");
    assert.match(patch.detail, /Quarter not due/);
  });

  await test("recordRun finishes the row as failed and rethrows when fn throws", async () => {
    const { store, calls } = fakeStore();
    const boom = new Error("source unreachable");
    await assert.rejects(
      recordRun("j", async () => { throw boom; }, { store: () => store, notify: quiet }),
      (err) => err === boom,
    );
    const patch = calls[1].args[1] as { status: string; detail: string; rows_fetched: number | null };
    assert.equal(patch.status, "failed");
    assert.equal(patch.detail, "source unreachable");
    assert.equal(patch.rows_fetched, null);
  });

  await test("a job that counted errors without throwing is recorded as failed, even with rows", async () => {
    const { store, calls } = fakeStore();
    await recordRun("j", async () => ({ rowsFetched: 9, rowsChanged: 2, failed: "1 error(s).", value: null }), { store: () => store, notify: quiet });
    assert.equal((calls[1].args[1] as { status: string }).status, "failed");
  });

  await test("if the heartbeat cannot start, the job still runs and Slack is told", async () => {
    const sent: string[] = [];
    let ran = false;
    const value = await recordRun(
      "j",
      async () => { ran = true; return { rowsFetched: 1, rowsChanged: 0, value: 42 }; },
      {
        store: () => ({ start: async () => { throw new Error("database down"); }, finish: async () => { throw new Error("must not be called"); } }),
        notify: async (m) => { sent.push(m); },
      },
    );
    assert.equal(ran, true);
    assert.equal(value, 42);
    assert.equal(sent.length, 1);
    assert.match(sent[0], /database down/);
  });

  await test("if the store cannot even be built (no credentials), the job still runs", async () => {
    const sent: string[] = [];
    const value = await recordRun("j", async () => ({ rowsFetched: 1, rowsChanged: 0, value: "ran" }), {
      store: () => { throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"); },
      notify: async (m) => { sent.push(m); },
    });
    assert.equal(value, "ran");
    assert.equal(sent.length, 1);
  });

  await test("a heartbeat that cannot finish does not hide the job's result or its error", async () => {
    const sent: string[] = [];
    const broken = () => ({ start: async () => "row-1", finish: async () => { throw new Error("timeout"); } });
    assert.equal(await recordRun("j", async () => ({ rowsFetched: 1, rowsChanged: 0, value: "kept" }), { store: broken, notify: async (m) => { sent.push(m); } }), "kept");
    const boom = new Error("the job's own error");
    await assert.rejects(recordRun("j", async () => { throw boom; }, { store: broken, notify: async (m) => { sent.push(m); } }), (e) => e === boom);
    assert.equal(sent.length, 2);
  });

  await test("a Slack failure while reporting a heartbeat problem does not stop the job", async () => {
    const value = await recordRun("j", async () => ({ rowsFetched: 1, rowsChanged: 0, value: "ran" }), {
      store: () => { throw new Error("no store"); },
      notify: async () => { throw new Error("slack down"); },
    });
    assert.equal(value, "ran");
  });

  // --- what each job's result means --------------------------------------

  const cpuc = { inserted: 0, updated: 0, unchanged: 0, notYetPosted: [] as string[], overdue: [] as string[], errors: 0, dbQuarters: [], pilot: { inserted: 0, updated: 0, unchanged: 0, missing: [] } };

  await test("CPUC: nothing read while a quarter is awaited within the normal lag is ok", () => {
    const o = cpucOutcome({ ...cpuc, notYetPosted: ["2026 Q4"] });
    assert.equal(statusForOutcome(o), "ok");
    assert.match(detailForOutcome(o) ?? "", /2026 Q4/);
  });

  await test("CPUC: nothing read with a quarter overdue is empty, the silent failure this exists for", () => {
    assert.equal(statusForOutcome(cpucOutcome({ ...cpuc, notYetPosted: ["2026 Q4"], overdue: ["2026 Q3"] })), "empty");
    assert.equal(statusForOutcome(cpucOutcome(cpuc)), "empty");
  });

  await test("CPUC: unchanged filings count as fetched; errors make the run failed", () => {
    const o = cpucOutcome({ ...cpuc, unchanged: 2, inserted: 1, pilot: { ...cpuc.pilot, updated: 1 } });
    assert.equal(o.rowsFetched, 4);
    assert.equal(o.rowsChanged, 2);
    assert.equal(statusForOutcome(o), "ok");
    assert.equal(statusForOutcome(cpucOutcome({ ...cpuc, unchanged: 2, errors: 1 })), "failed");
  });

  await test("EDGAR: an index that lists nothing is empty, never expected", () => {
    assert.equal(statusForOutcome(edgarOutcome({ checked: 0, created: 0, skipped_existing: 0, skipped_not_results: 0, errors: 0 })), "empty");
    assert.equal(statusForOutcome(edgarOutcome({ checked: 12, created: 0, skipped_existing: 12, skipped_not_results: 0, errors: 0 })), "ok");
    assert.equal(statusForOutcome(edgarOutcome({ checked: 12, created: 0, skipped_existing: 12, skipped_not_results: 0, errors: 2 })), "failed");
  });

  await test("transcripts: zero is expected only when nothing was asked for", () => {
    assert.equal(statusForOutcome(transcriptOutcome({ probed: 0, found: 0, created: 0, skipped_existing: 11, errors: 0 })), "ok");
    // Asked and found nothing: the pattern of the six green no-op runs.
    assert.equal(statusForOutcome(transcriptOutcome({ probed: 6, found: 0, created: 0, skipped_existing: 10, errors: 0 })), "empty");
    // Nothing asked and nothing on file: no targets resolved at all.
    assert.equal(statusForOutcome(transcriptOutcome({ probed: 0, found: 0, created: 0, skipped_existing: 0, errors: 0 })), "empty");
    assert.equal(statusForOutcome(transcriptOutcome({ probed: 3, found: 1, created: 1, skipped_existing: 10, errors: 0 })), "ok");
  });

  await test("extraction: an empty queue is ok, a fatal is failed, a failed document is not a failed run", () => {
    assert.equal(statusForOutcome(extractionOutcome({ processed: [], remaining_pending: 0 })), "ok");
    assert.equal(statusForOutcome(extractionOutcome({ processed: [], remaining_pending: 0, fatal: "Extraction fatal error: no key" })), "failed");
    const ev = { event_id: "e", label: "l", passages_total: 1, passages_relevant: 1, chunks: 1, mentions: 3, dropped: 0 };
    const o = extractionOutcome({ processed: [{ ...ev, status: "extracted" }, { ...ev, status: "failed", mentions: 0 }], remaining_pending: 2 } as never);
    assert.equal(statusForOutcome(o), "ok");
    assert.equal(o.rowsFetched, 2);
    assert.equal(o.rowsChanged, 3);
    assert.match(o.detail ?? "", /1 failed to extract/);
  });

  // Codex review, pull request 18: a failed queue read must not be recorded
  // as "Nothing pending."
  const fakeClient = (answer: unknown) => {
    const chain: unknown = new Proxy(function () {}, {
      get: (_t, prop) => (prop === "then" ? (resolve: (v: unknown) => void) => resolve(answer) : chain),
      apply: () => chain,
    });
    return chain as never;
  };
  const noModel = async () => { throw new Error("the model must not be called"); };

  await test("extraction: a queue read that errors is a fatal and a failed run, not an empty queue", async () => {
    const r = await runExtraction({ client: fakeClient({ data: null, error: { message: "connection refused" }, count: null }), callModel: noModel as never });
    assert.match(r.fatal ?? "", /could not read the extraction queue: connection refused/);
    assert.equal(statusForOutcome(extractionOutcome(r)), "failed");
  });

  await test("extraction: a queue read that returns no rows and no error is an empty queue", async () => {
    const r = await runExtraction({ client: fakeClient({ data: [], error: null, count: 0 }), callModel: noModel as never });
    assert.equal(r.fatal, undefined);
    assert.equal(statusForOutcome(extractionOutcome(r)), "ok");
  });

  await test("extraction: a pending count that cannot be read is a fatal", async () => {
    const r = await runExtraction({ client: fakeClient({ data: [], error: null, count: null }), callModel: noModel as never });
    assert.match(r.fatal ?? "", /could not count pending events/);
  });

  test("the extraction job is not called late inside GitHub's real gaps, and is after a day", () => {
  const exp = JOB_EXPECTATIONS.find((e) => e.job === "extract-earnings")!;
  // The longest gap between scheduled runs observed in November 2026 was
  // under 14 hours.
  assert.ok(exp.cadenceHours >= 14, "must tolerate the gaps GitHub actually leaves");
  assert.ok(exp.cadenceHours <= 24, "a full day without a run must still be flagged");
});

if (failures > 0) {
    console.error(`\n${failures} test(s) failed`);
    process.exit(1);
  }
  console.log("\nall job health tests passed");
}

main();
