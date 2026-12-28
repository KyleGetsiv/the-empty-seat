// lib/job-health.ts
// Decides whether each scheduled job is alive, from its rows in job_runs.
// Spec: plans/lane-5-heartbeat-health-inbox.md, part A.
//
// Pure: no database, no clock. `now` is a parameter. The project went stale
// twice because a job could stop, or run and fetch nothing, without anyone
// being told (reference: 16 green no-op runs, May to August 2026).

export type RunStatus = "running" | "ok" | "empty" | "failed";

export interface JobRun {
  job: string;
  started_at: string;
  finished_at: string | null;
  status: RunStatus | string;
  rows_fetched: number | null;
  rows_changed: number | null;
  detail: string | null;
}

export interface JobExpectation {
  job: string;
  // What the job is, in words the owner would use.
  label: string;
  // A run must have started within this many hours. Set above the schedule's
  // interval, because GitHub Actions starts scheduled runs late.
  cadenceHours: number;
  // Consecutive `empty` runs allowed before the job is flagged.
  toleratedEmptyRuns: number;
  // A `running` row older than this never finished: the process died.
  timeoutHours: number;
}

// Job names are the workflow file names. Cadences follow the cron lines in
// .github/workflows; change them together.
export const JOB_EXPECTATIONS: readonly JobExpectation[] = [
  // Weekly (Mondays). Zero rows while CPUC has not posted a quarter is
  // declared as expected by the job itself, so an unexplained empty run is rare.
  { job: "scrape-cpuc", label: "CPUC quarterly reports", cadenceHours: 8 * 24, toleratedEmptyRuns: 1, timeoutHours: 2 },
  // Daily. An empty run means the SEC index listed no tracked filings at all.
  { job: "scrape-edgar", label: "SEC filings", cadenceHours: 36, toleratedEmptyRuns: 1, timeoutHours: 2 },
  // Weekly (Wednesdays). Finds nothing in most weeks between calls, so
  // several empties are normal; more than six weeks of them is not.
  { job: "scrape-transcripts", label: "Earnings call transcripts", cadenceHours: 8 * 24, toleratedEmptyRuns: 6, timeoutHours: 2 },
  // Scheduled hourly, but GitHub does not run it hourly. Its scheduled runs
  // in November 2026 started 5 to 14 hours apart (24 consecutive runs,
  // 2026-11-22 to 11-30). Four hours, the first value here, would have
  // flagged a healthy job most days. A day without a run is the signal.
  // "Nothing pending" is declared as expected, so it is never empty.
  { job: "extract-earnings", label: "Earnings extraction", cadenceHours: 24, toleratedEmptyRuns: 0, timeoutHours: 2 },
  // Tuesdays and Fridays. Every run reads at least the newest report, so a
  // run that fetched nothing means the program page listed none: flagged at once.
  { job: "scrape-txdmv", label: "Texas DMV authorized vehicles", cadenceHours: 5 * 24, toleratedEmptyRuns: 0, timeoutHours: 1 },
];

export type JobHealthStatus = "healthy" | "late" | "empty_streak" | "failing";

export interface JobHealth {
  job: string;
  label: string;
  status: JobHealthStatus;
  // One plain sentence saying why.
  reason: string;
  // No row at all for this job.
  neverRun: boolean;
  // Never run, and the heartbeat itself is younger than this job's cadence,
  // so its first scheduled run may simply not have come round yet. Shown as
  // never run; not worth an alert.
  inFirstRunGrace: boolean;
  lastRun: JobRun | null;
  lastSuccess: JobRun | null;
  emptyStreak: number;
}

export interface JobAssessment {
  jobs: JobHealth[];
  // Job names present in the data that no expectation covers: a renamed or
  // new job nobody is watching.
  unknownJobs: string[];
}

const HOUR_MS = 3_600_000;

function ms(iso: string): number {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) throw new Error(`job_runs: not a timestamp: "${iso}"`);
  return t;
}

function hoursLabel(hours: number): string {
  if (hours < 48) return `${Math.round(hours)} hours`;
  return `${Math.round(hours / 24)} days`;
}

// heartbeatSince: started_at of the oldest row in job_runs for any job, or
// null if the table is empty. Used only for the first-run grace.
export function assessJobs(
  runs: readonly JobRun[],
  expectations: readonly JobExpectation[],
  now: Date,
  heartbeatSince: string | null = null,
): JobAssessment {
  const nowMs = now.getTime();
  const known = new Set(expectations.map((e) => e.job));
  const unknownJobs = [...new Set(runs.map((r) => r.job).filter((j) => !known.has(j)))].sort();

  const jobs = expectations.map((exp): JobHealth => {
    const mine = runs.filter((r) => r.job === exp.job).sort((a, b) => ms(b.started_at) - ms(a.started_at));
    const base = { job: exp.job, label: exp.label };

    if (mine.length === 0) {
      const heartbeatAgeHours = heartbeatSince === null ? null : (nowMs - ms(heartbeatSince)) / HOUR_MS;
      const inFirstRunGrace = heartbeatAgeHours !== null && heartbeatAgeHours <= exp.cadenceHours;
      return {
        ...base,
        status: "late",
        reason: inFirstRunGrace
          ? `Never run. Its first scheduled run is expected within ${hoursLabel(exp.cadenceHours)} of the heartbeat starting.`
          : `Never run. Expected at least every ${hoursLabel(exp.cadenceHours)}.`,
        neverRun: true,
        inFirstRunGrace,
        lastRun: null,
        lastSuccess: null,
        emptyStreak: 0,
      };
    }

    const lastRun = mine[0];
    const finished = mine.filter((r) => r.status !== "running");
    const lastFinished = finished[0] ?? null;
    const lastSuccess = finished.find((r) => r.status === "ok") ?? null;
    let emptyStreak = 0;
    for (const r of finished) {
      if (r.status !== "empty") break;
      emptyStreak++;
    }
    const rest = { neverRun: false, inFirstRunGrace: false, lastRun, lastSuccess, emptyStreak };

    // Most serious first: a job can be both late and failing, and failing is
    // the one to act on.
    const stuck = mine.find((r) => r.status === "running" && nowMs - ms(r.started_at) > exp.timeoutHours * HOUR_MS);
    // Only a stuck run newer than the last finished one matters: an old
    // orphan followed by good runs is history.
    if (stuck && (!lastFinished || ms(stuck.started_at) > ms(lastFinished.started_at))) {
      return {
        ...base,
        ...rest,
        status: "failing",
        reason: `A run started ${hoursLabel((nowMs - ms(stuck.started_at)) / HOUR_MS)} ago and never finished.`,
      };
    }
    if (lastFinished && lastFinished.status === "failed") {
      return {
        ...base,
        ...rest,
        status: "failing",
        reason: `The latest run failed${lastFinished.detail ? `: ${lastFinished.detail}` : "."}`,
      };
    }
    if (lastFinished && !["ok", "empty"].includes(lastFinished.status)) {
      return { ...base, ...rest, status: "failing", reason: `The latest run has an unrecognized status "${lastFinished.status}".` };
    }
    if (emptyStreak > exp.toleratedEmptyRuns) {
      return {
        ...base,
        ...rest,
        status: "empty_streak",
        reason: `The last ${emptyStreak} runs finished without error and fetched nothing (${exp.toleratedEmptyRuns} tolerated).`,
      };
    }
    const sinceLastHours = (nowMs - ms(lastRun.started_at)) / HOUR_MS;
    if (sinceLastHours > exp.cadenceHours) {
      return {
        ...base,
        ...rest,
        status: "late",
        reason: `No run in the last ${hoursLabel(sinceLastHours)}. Expected at least every ${hoursLabel(exp.cadenceHours)}.`,
      };
    }
    return { ...base, ...rest, status: "healthy", reason: "Running on schedule." };
  });

  return { jobs, unknownJobs };
}

// The one Slack message the daily check sends, or null when there is
// nothing to say. Jobs still inside their first-run grace are left out.
export function unhealthySummary(assessment: JobAssessment): string | null {
  const bad = assessment.jobs.filter((j) => j.status !== "healthy" && !j.inFirstRunGrace);
  if (bad.length === 0 && assessment.unknownJobs.length === 0) return null;
  const parts = bad.map((j) => `${j.label} (${j.job}): ${j.status.replace("_", " ")}. ${j.reason}`);
  if (assessment.unknownJobs.length > 0) {
    parts.push(`Unwatched job name(s) in job_runs: ${assessment.unknownJobs.join(", ")}. Add an expectation in lib/job-health.ts.`);
  }
  return `Job health: ${bad.length} of ${assessment.jobs.length} scheduled jobs need attention. ${parts.join(" | ")}`;
}
