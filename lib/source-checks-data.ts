// lib/source-checks-data.ts
// The reads behind /data/freshness. All through the public client: the one
// fact taken from the closed job_runs table comes through the function
// public_source_checks() (migration 0026), and everything else is in tables
// the public can already read. Spec: plans/lane-51-freshness.md.
//
// Every read throws on error. A freshness page that shows "never" because a
// query failed would be the quiet failure this page exists to prevent.

import { JOB_EXPECTATIONS } from "./job-health";
import { TX_METRIC } from "./scrapers/txdmv";
import { checkDay, sourceLines, type SourceCheckRow, type SourceLine } from "./source-checks";
import { createSupabasePublicClient } from "./supabase/public";

const FILING_TYPES = ["10-K", "10-Q", "8-K", "6-K", "20-F"];
const CPUC_TIERS = ["deployment", "pilot"];

const quarterOf = (periodStart: string): string => {
  const [y, m] = periodStart.split("-").map(Number);
  return `Q${Math.floor((m - 1) / 3) + 1} ${y}`;
};
const dayOf = (date: string): string => checkDay(`${date.slice(0, 10)}T00:00:00Z`);

export async function getSourceLines(now: Date): Promise<SourceLine[]> {
  const supabase = createSupabasePublicClient();
  const [checks, cpuc, filing, call, texas] = await Promise.all([
    supabase.rpc("public_source_checks"),
    // Both permits: the source covers Waymo's deployment filings and the pilot
    // carriers', and either can be the newer (Codex review, pull request 163).
    supabase.from("ride_estimates").select("period_start").in("tier", CPUC_TIERS).is("city_id", null).order("period_start", { ascending: false }).limit(1),
    supabase.from("earnings_events").select("event_date").in("event_type", FILING_TYPES).order("event_date", { ascending: false }).limit(1),
    supabase.from("earnings_events").select("event_date").eq("event_type", "earnings_call").order("event_date", { ascending: false }).limit(1),
    supabase.from("disclosed_metrics").select("as_of").eq("metric", TX_METRIC).order("as_of", { ascending: false }).limit(1),
  ]);
  if (checks.error) throw new Error(`freshness: public_source_checks failed: ${checks.error.message}`);
  if (cpuc.error) throw new Error(`freshness: ride_estimates read failed: ${cpuc.error.message}`);
  if (filing.error) throw new Error(`freshness: earnings_events (filings) read failed: ${filing.error.message}`);
  if (call.error) throw new Error(`freshness: earnings_events (calls) read failed: ${call.error.message}`);
  if (texas.error) throw new Error(`freshness: disclosed_metrics read failed: ${texas.error.message}`);

  const newest: Record<string, string | null> = {
    "scrape-cpuc": cpuc.data?.[0] ? quarterOf(cpuc.data[0].period_start) : null,
    "scrape-edgar": filing.data?.[0] ? dayOf(filing.data[0].event_date) : null,
    "scrape-transcripts": call.data?.[0] ? dayOf(call.data[0].event_date) : null,
    "scrape-txdmv": texas.data?.[0] ? dayOf(texas.data[0].as_of) : null,
  };
  return sourceLines((checks.data ?? []) as SourceCheckRow[], JOB_EXPECTATIONS, now, newest);
}
