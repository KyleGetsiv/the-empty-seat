// lib/admin-health.ts
// Everything /admin/health shows, read with the service role. Server-only:
// imported by the admin page under the auth gate, never by a client
// component. Spec: plans/lane-5-heartbeat-health-inbox.md, part B.
//
// Every read throws on error. A health page that shows zeros because a
// query failed is worse than one that shows the failure.

import { supabaseAdmin } from "@/lib/supabase/admin";
import { assessJobs, JOB_EXPECTATIONS, type JobAssessment } from "@/lib/job-health";
import { readJobRuns } from "@/lib/job-health-read";

export interface DataFreshness {
  // period_start of the newest CPUC deployment quarter on file.
  newestCpucQuarterStart: string | null;
  // Newest snapshot date per operator program; null where there is none.
  snapshots: { program: string; newest: string | null }[];
  // Newest earnings event whose mentions have all been reviewed.
  newestReviewedEvent: { date: string; label: string } | null;
  pendingMentions: number;
  pendingProposals: number;
}

export interface AdminHealth {
  assessment: JobAssessment;
  freshness: DataFreshness;
}

function must<T>(what: string, res: { data: T | null; error: { message: string } | null }): T {
  if (res.error || res.data === null) throw new Error(`health: ${what} read failed: ${res.error?.message ?? "no data"}`);
  return res.data;
}

function mustCount(what: string, res: { count: number | null; error: { message: string } | null }): number {
  if (res.error || res.count === null) throw new Error(`health: ${what} count failed: ${res.error?.message ?? "no count"}`);
  return res.count;
}

export async function getAdminHealth(now: Date): Promise<AdminHealth> {
  const [jobRuns, cpuc, programs, snapshots, reviewed, pendingMentions, pendingProposals] = await Promise.all([
    readJobRuns(supabaseAdmin, JOB_EXPECTATIONS),
    supabaseAdmin
      .from("ride_estimates")
      .select("period_start")
      .eq("tier", "deployment")
      .is("city_id", null)
      .order("period_start", { ascending: false })
      .limit(1),
    supabaseAdmin.from("operator_programs").select("id, display_name").eq("is_active", true).order("display_name"),
    supabaseAdmin.from("competitor_snapshots").select("program_id, snapshot_date").order("snapshot_date", { ascending: false }),
    supabaseAdmin
      .from("earnings_events")
      .select("event_date, fiscal_period, event_type, filer:companies!earnings_events_company_id_fkey(display_name)")
      .eq("processing_status", "reviewed")
      .order("event_date", { ascending: false })
      .limit(1),
    supabaseAdmin.from("waymo_mentions").select("id", { count: "exact", head: true }).eq("review_status", "pending"),
    supabaseAdmin.from("proposed_changes").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const newestByProgram = new Map<string, string>();
  for (const s of must("competitor_snapshots", snapshots)) {
    if (!newestByProgram.has(s.program_id)) newestByProgram.set(s.program_id, s.snapshot_date);
  }
  const ev = must("earnings_events", reviewed)[0] ?? null;

  return {
    assessment: assessJobs(jobRuns.runs, JOB_EXPECTATIONS, now, jobRuns.heartbeatSince),
    freshness: {
      newestCpucQuarterStart: must("ride_estimates", cpuc)[0]?.period_start ?? null,
      snapshots: must("operator_programs", programs).map((p) => ({ program: p.display_name, newest: newestByProgram.get(p.id) ?? null })),
      newestReviewedEvent: ev
        ? {
            date: ev.event_date,
            label: `${(ev.filer as unknown as { display_name: string } | null)?.display_name ?? "Unknown filer"} ${ev.fiscal_period} (${ev.event_type})`,
          }
        : null,
      pendingMentions: mustCount("pending mentions", pendingMentions),
      pendingProposals: mustCount("pending proposals", pendingProposals),
    },
  };
}
