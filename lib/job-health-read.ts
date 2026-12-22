// lib/job-health-read.ts
// Reads what assessJobs needs from job_runs. Server-only: callers pass the
// service-role client (job_runs has no anon access). Used by the daily
// health check, and by /admin/health when it is built (lane 5B).
//
// Read per job, not as one window: Supabase caps a response at 1000 rows,
// and an hourly job would crowd the weekly ones out of any single query.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/types";
import type { JobExpectation, JobRun } from "@/lib/job-health";

// Enough to see past the longest tolerated empty streak with room to spare.
export const RUNS_PER_JOB = 50;

const COLUMNS = "job, started_at, finished_at, status, rows_fetched, rows_changed, detail";

export interface JobRunsRead {
  runs: JobRun[];
  // started_at of the oldest row for any job, or null if the table is empty.
  heartbeatSince: string | null;
}

// Throws on any failed read: an error must never read as "no runs".
export async function readJobRuns(
  client: SupabaseClient<Database>,
  expectations: readonly JobExpectation[],
): Promise<JobRunsRead> {
  const names = expectations.map((e) => e.job);
  const [perJob, strangers, oldest] = await Promise.all([
    Promise.all(
      names.map((job) =>
        client.from("job_runs").select(COLUMNS).eq("job", job).order("started_at", { ascending: false }).limit(RUNS_PER_JOB),
      ),
    ),
    // Rows under a name nobody expects, so a renamed job is noticed.
    client
      .from("job_runs")
      .select(COLUMNS)
      .not("job", "in", `(${names.map((n) => `"${n}"`).join(",")})`)
      .order("started_at", { ascending: false })
      .limit(RUNS_PER_JOB),
    client.from("job_runs").select("started_at").order("started_at", { ascending: true }).limit(1),
  ]);
  const runs: JobRun[] = [];
  perJob.forEach((res, i) => {
    if (res.error || !res.data) throw new Error(`job_runs read failed for ${names[i]}: ${res.error?.message ?? "no data"}`);
    runs.push(...(res.data as JobRun[]));
  });
  if (strangers.error || !strangers.data) throw new Error(`job_runs read failed (unexpected names): ${strangers.error?.message ?? "no data"}`);
  runs.push(...(strangers.data as JobRun[]));
  if (oldest.error || !oldest.data) throw new Error(`job_runs read failed (oldest row): ${oldest.error?.message ?? "no data"}`);
  return { runs, heartbeatSince: oldest.data[0]?.started_at ?? null };
}
